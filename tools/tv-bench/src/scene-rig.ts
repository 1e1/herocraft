/**
 * Scène d'essai : la vraie `DioramaScene` de l'application sur une vraie carte générée, plus les charges
 * FACTICES des paliers (eau, sol lourd, textures de données, particules, précipitations, bloom).
 *
 * Rien n'est modifié dans `src/` : on importe, on masque (`isVisible`) et on ajoute. `configure` est
 * idempotent : il part de la configuration voulue et active, crée ou détruit ce qu'il faut.
 */
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Engine } from '@babylonjs/core/Engines/engine';
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { DioramaScene } from '../../../src/renderer/diorama-scene';
import { HERO_CHARACTER_PATH, loadHeroCharacter, type HeroCharacter } from '../../../src/renderer/hero-character';
import { MapGenerator } from '../../../src/core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS, footprintBaseY, footprintCenterWorld } from '../../../src/core/terrain/surface';
import type { GeneratedMap } from '../../../src/core/types';
import type { Probe } from './measure';

export interface Cfg {
  terrain?: boolean;
  kit?: boolean;
  heros?: boolean;
  eau?: boolean;
  solLourd?: boolean;
  majTextures?: boolean;
  particules?: number;
  pluie?: boolean;
  bloom?: boolean;
  echelle?: number;
}
export type Feature = 'eau' | 'solLourd' | 'majTextures' | 'particules' | 'pluie' | 'bloom' | 'herosSupplementaires';

const BROKEN = new Map<Feature, string>();
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
async function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<T>((_, j) => { t = setTimeout(() => j(new Error(`délai dépassé (${ms / 1000} s) : ${what}`)), ms); })]);
  } finally { if (t) clearTimeout(t); }
}

export interface RigContext {
  webglVersion: number;
  antialiasDemande: boolean;
  antialiasAccorde: boolean | null;
  samples: number | null;
  canvas: { width: number; height: number };
  personnageCharge: boolean;
}

export class Rig {
  readonly canvas: HTMLCanvasElement;
  readonly diorama: DioramaScene;
  readonly scene: Scene;
  readonly engine: Engine;
  readonly probe: Probe;
  readonly surface = { ...DEFAULT_SURFACE_OPTIONS } /* [SPEC-RND-004] relief par défaut (organique) */;
  map: GeneratedMap | null = null;
  /** Graine de la carte chargée (null avant la première). */
  seed: string | null = null;
  /** Personnages supplémentaires (le premier héros est celui de `DioramaScene`). */
  private extraHeroes: HeroCharacter[] = [];
  /** Charges factices qui ont échoué une fois : sautées ensuite, et signalées (partagé entre contextes : c'est l'appareil qui manque). */
  readonly broken = BROKEN;
  private extras = new Set<AbstractMesh>();
  private water: { mesh: Mesh; mat: ShaderMaterial } | null = null;
  private heavy: { mesh: Mesh; mat: ShaderMaterial; ground: RawTexture; light: RawTexture; groundData: Uint8Array; lightData: Uint8Array } | null = null;
  private rain: { mesh: Mesh; mat: ShaderMaterial } | null = null;
  private particles: { count: number; ps: ParticleSystem; tex: RawTexture } | null = null;
  private pipeline: DefaultRenderingPipeline | null = null;
  private updates = false;
  private nextGround = 0;
  private nextLight = 0;
  /** Nombre de réécritures de textures de données depuis le dernier relevé. */
  uploads = { sol: 0, lumiere: 0 };
  private cpuTimes: number[] = [];
  private frameStart = 0;
  readonly antialiasDemande: boolean;

  private constructor(host: HTMLElement, antialias: boolean) {
    this.antialiasDemande = antialias;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'renderCanvas';
    host.appendChild(this.canvas);
    if (!antialias) {
      // `DioramaScene` demande toujours l'anticrénelage : on le retire à la création du contexte.
      const orig = HTMLCanvasElement.prototype.getContext;
      (this.canvas as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string, attrs?: Record<string, unknown>) {
        return (orig as (t: string, a?: unknown) => RenderingContext | null).call(this, type, { ...(attrs ?? {}), antialias: false });
      };
    }
    this.diorama = new DioramaScene(this.canvas);
    this.scene = this.diorama.getScene();
    this.engine = this.scene.getEngine() as Engine;
    const instr = new SceneInstrumentation(this.scene);
    this.engine.onBeginFrameObservable.add(() => { this.frameStart = performance.now(); });
    this.engine.onEndFrameObservable.add(() => { if (this.frameStart) this.cpuTimes.push(performance.now() - this.frameStart); });
    this.scene.onBeforeRenderObservable.add(() => this.tick());
    this.probe = {
      drawCalls: () => instr.drawCallsCounter.current,
      triangles: () => this.scene.getActiveIndices() / 3,
      takeCpuTimes: () => { const t = this.cpuTimes; this.cpuTimes = []; return t; }
    };
  }

  /** Phase 1 : moteur, scène vide, personnage du héros chargé puis masqué. */
  static async create(host: HTMLElement, antialias = true): Promise<Rig> {
    const rig = new Rig(host, antialias);
    const props = rig.diorama.getPropsRenderer();
    for (let i = 0; i < 400 && !props.getHeroCharacter(); i++) await sleep(50);
    rig.configure({});
    return rig;
  }

  context(): RigContext {
    const gl = (this.engine as unknown as { _gl?: WebGLRenderingContext })._gl;
    let attrs: WebGLContextAttributes | null = null, samples: number | null = null;
    try { attrs = gl?.getContextAttributes() ?? null; samples = gl ? gl.getParameter(gl.SAMPLES) : null; } catch { /* contexte perdu */ }
    return {
      webglVersion: this.engine.webGLVersion,
      antialiasDemande: this.antialiasDemande,
      antialiasAccorde: attrs ? !!attrs.antialias : null,
      samples,
      canvas: { width: this.canvas.width, height: this.canvas.height },
      personnageCharge: !!this.diorama.getPropsRenderer().getHeroCharacter()
    };
  }

  /** Phase 2 : carte générée, kit attendu, trois héros de plus. */
  async loadBoard(seed: string): Promise<void> {
    this.seed = null;
    const map = MapGenerator.generate({ seed });
    this.disposeBoardExtras();
    this.map = map;
    this.diorama.loadMap(map, 'BOTW_DIORAMA', this.surface);
    const kr = this.diorama.getKitRenderer();
    for (let i = 0; i < 600 && map.placements.length > 0; i++) {
      const s = kr.getStats();
      if (s.sources > 0 && s.fallbackSources === 0) break;
      await sleep(50);
    }
    const st = kr.getStats();
    if (map.placements.length > 0 && (st.sources === 0 || st.fallbackSources > 0)) throw new Error(`kit non chargé (${JSON.stringify(st)})`);
    if (this.extraHeroes.length === 0 && !this.broken.has('herosSupplementaires')) {
      try {
        const url = new URL(HERO_CHARACTER_PATH, document.baseURI).href;
        for (let i = 0; i < 3; i++) this.extraHeroes.push(await within(loadHeroCharacter(this.scene, url), 30000, 'personnage'));
      } catch (e) { this.broken.set('herosSupplementaires', String((e as Error)?.message ?? e)); }
    }
    this.placeExtraHeroes();
    await within(this.scene.whenReadyAsync(), 30000, 'scène prête');
    for (let i = 0; i < 5; i++) await frame();
    this.seed = seed;
  }

  private placeExtraHeroes(): void {
    const map = this.map!;
    const sp = map.heroSpawn;
    const offsets = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]];
    let k = 0;
    for (const [dx, dy] of offsets) {
      if (k >= this.extraHeroes.length) break;
      const x = sp.x + dx, y = sp.y + dy;
      if (x < 0 || y < 0 || x > map.width - 2 || y > map.height - 2) continue;
      const c = footprintCenterWorld(map, x, y, 2, 2);
      this.extraHeroes[k++].root.position.set(c.x, footprintBaseY(map, x, y, 2, 2, this.surface), c.z);
    }
  }

  private allHeroes(): HeroCharacter[] {
    const main = this.diorama.getPropsRenderer().getHeroCharacter();
    return main ? [main, ...this.extraHeroes] : this.extraHeroes.slice();
  }

  heroCount(): number { return this.allHeroes().length; }

  /** Applique une configuration ; renvoie les charges sautées parce qu'elles ont échoué plus tôt. Lève à la première charge qui échoue. */
  configure(cfg: Cfg): string[] {
    const skipped: string[] = [];
    // Maillages de l'application : terrain, héros, et tout le reste (kit, semis, pion de repli, chemin).
    const heroRoots = this.allHeroes().map(h => h.root);
    for (const m of this.scene.meshes) {
      if (this.extras.has(m)) continue;
      const hero = m.name.startsWith('hero_') || heroRoots.some(r => m === r || m.isDescendantOf(r));
      const on = m.name === 'terrain_diorama' ? !!cfg.terrain : hero ? !!cfg.heros : !!cfg.kit;
      m.isVisible = on;
    }
    for (const h of this.allHeroes()) {
      if (!h.idle) continue;
      if (cfg.heros && !h.idle.isPlaying) h.idle.play(true);
      else if (!cfg.heros && h.idle.isPlaying) h.idle.pause();
    }
    const want = (f: Feature, on: boolean | undefined, apply: (on: boolean) => void) => {
      if (on && this.broken.has(f)) { skipped.push(f); return; }
      try { apply(!!on); } catch (e) {
        const msg = String((e as Error)?.message ?? e);
        this.broken.set(f, msg);
        try { apply(false); } catch { /* nettoyage au mieux */ }
        throw new Error(`${f} : ${msg}`);
      }
    };
    want('eau', cfg.eau, on => this.setWater(on));
    want('solLourd', cfg.solLourd, on => this.setHeavy(on));
    want('majTextures', cfg.majTextures, on => {
      if (on && !this.heavy) throw new Error('exige le sol lourd');
      this.updates = on;
    });
    want('particules', (cfg.particules ?? 0) > 0, on => this.setParticles(on ? cfg.particules! : 0));
    want('pluie', cfg.pluie, on => this.setRain(on));
    want('bloom', cfg.bloom, on => this.setBloom(on));
    this.engine.setHardwareScalingLevel(cfg.echelle ?? 1);
    return skipped;
  }

  /** Attend que les matériaux factices actifs soient compilés ; lève l'erreur de compilation s'il y en a une. */
  async waitShaders(): Promise<void> {
    const pairs: [string, ShaderMaterial, Mesh][] = [];
    if (this.water) pairs.push(['eau', this.water.mat, this.water.mesh]);
    if (this.heavy) pairs.push(['solLourd', this.heavy.mat, this.heavy.mesh]);
    if (this.rain) pairs.push(['pluie', this.rain.mat, this.rain.mesh]);
    for (const [name, mat, mesh] of pairs) {
      for (let i = 0; ; i++) {
        if (mat.isReady(mesh, mesh.hasThinInstances)) break;
        const err = mat.getEffect()?.getCompilationError?.();
        if (err) { this.broken.set(name as Feature, err); throw new Error(`shader ${mat.name} : ${err}`); }
        if (i > 300) throw new Error(`shader ${mat.name} non prêt après 15 s`);
        await sleep(50);
      }
    }
    await within(this.scene.whenReadyAsync(), 30000, 'scène prête');
  }

  extrasInfo() {
    return {
      particulesActives: this.particles ? this.particles.ps.getActiveCount() : 0,
      personnagesCharges: this.heroCount(),
      echelle: this.engine.getHardwareScalingLevel(),
      tailleRendu: { width: this.engine.getRenderWidth(), height: this.engine.getRenderHeight() }
    };
  }

  dispose(): void {
    this.disposeBoardExtras();
    const gl = (this.engine as unknown as { _gl?: WebGLRenderingContext })._gl;
    this.engine.stopRenderLoop();
    this.engine.dispose();
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* déjà perdu */ }
    this.canvas.remove();
  }

  // ---------- charges factices ----------

  private board() {
    const map = this.map;
    if (!map) throw new Error('aucune carte chargée');
    const t = this.scene.getMeshByName('terrain_diorama');
    if (!t) throw new Error('terrain absent');
    t.computeWorldMatrix(true);
    const bb = t.getBoundingInfo().boundingBox;
    return { w: map.width, h: map.height, minY: bb.minimumWorld.y, maxY: bb.maximumWorld.y };
  }

  private disposeBoardExtras(): void {
    this.setWater(false); this.setHeavy(false); this.setRain(false); this.setParticles(0); this.setBloom(false);
    this.updates = false;
  }

  private tick(): void {
    const now = performance.now();
    const t = (now / 1000) % 600; // ramené sur une période : `mediump` perd la précision sur un temps qui croît
    this.water?.mat.setFloat('uTime', t);
    this.heavy?.mat.setFloat('uTime', t);
    this.rain?.mat.setFloat('uTime', t);
    if (this.updates && this.heavy) {
      if (now >= this.nextGround) { this.nextGround = now + 100; this.rewrite(this.heavy.groundData, 216, 120, t); this.heavy.ground.update(this.heavy.groundData); this.uploads.sol++; }
      if (now >= this.nextLight) { this.nextLight = now + 1000 / 15; this.rewrite(this.heavy.lightData, 108, 60, t * 1.7); this.heavy.light.update(this.heavy.lightData); this.uploads.lumiere++; }
    }
  }

  /** Réécrit toute la texture (tache mobile) : coût CPU de remplissage + envoi. */
  private rewrite(d: Uint8Array, w: number, h: number, t: number): void {
    const cx = (0.5 + 0.4 * Math.sin(t * 0.7)) * w, cy = (0.5 + 0.4 * Math.cos(t * 0.5)) * h, r2 = (w * 0.15) ** 2;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const dd = (x - cx) ** 2 + (y - cy) ** 2;
      const v = dd < r2 ? 255 - (255 * dd / r2) | 0 : 0;
      d[i] = v; d[i + 1] = (v >> 1) + ((x * 7 + y * 3) & 31); d[i + 2] = 128; d[i + 3] = 255;
    }
  }

  private setWater(on: boolean): void {
    if (!on) { if (this.water) { this.dropExtra(this.water.mesh); this.water.mat.dispose(); this.water = null; } return; }
    if (this.water) { this.water.mesh.isVisible = true; return; }
    const b = this.board();
    const mesh = MeshBuilder.CreateGround('eau_factice', { width: b.w, height: b.h, subdivisions: 1 }, this.scene);
    mesh.position.y = b.minY + 0.22 * (b.maxY - b.minY);
    mesh.isPickable = false;
    const mat = new ShaderMaterial('eau_factice', this.scene, { vertexSource: VS_UV, fragmentSource: FS_WATER }, {
      attributes: ['position', 'uv'], uniforms: ['worldViewProjection', 'uTime']
    });
    mesh.material = mat;
    this.extras.add(mesh);
    this.water = { mesh, mat };
  }

  private setHeavy(on: boolean): void {
    if (!on) {
      if (this.heavy) {
        this.dropExtra(this.heavy.mesh);
        for (const tx of this.heavy.mat.getActiveTextures()) tx.dispose();
        this.heavy.mat.dispose();
        this.heavy = null;
      }
      return;
    }
    if (this.heavy) { this.heavy.mesh.isVisible = true; return; }
    if (this.engine.webGLVersion < 2) throw new Error('WebGL 2 requis (tableau de textures)');
    const b = this.board();
    const s = this.scene;
    const lin = Texture.BILINEAR_SAMPLINGMODE;
    const fill = (w: number, h: number, seed: number) => {
      const d = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const x = i % w, y = (i / w) | 0;
        d[i * 4] = (x * 13 + y * 7 + seed) & 255; d[i * 4 + 1] = (x * 5 + y * 11 + seed * 3) & 255;
        d[i * 4 + 2] = ((x ^ y) * 9 + seed) & 255; d[i * 4 + 3] = 255;
      }
      return d;
    };
    const tex = (name: string, w: number, h: number, seed: number) => {
      const t = RawTexture.CreateRGBATexture(fill(w, h, seed), w, h, s, false, false, lin);
      t.name = name; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      return t;
    };
    const surface = tex('surface_factice', 216, 120, 1);
    const overlay = tex('overlay_factice', 216, 120, 2);
    const groundData = fill(216, 120, 3), lightData = fill(108, 60, 4);
    const ground = RawTexture.CreateRGBATexture(groundData, 216, 120, s, false, false, lin); ground.name = 'groundState_factice';
    const light = RawTexture.CreateRGBATexture(lightData, 108, 60, s, false, false, lin); light.name = 'boardLight_factice';
    // Tableau de 8 couches de 128² : motifs peints par code, une teinte par couche.
    const L = 8, N = 128, layers = new Uint8Array(N * N * 4 * L);
    for (let l = 0; l < L; l++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = ((l * N + y) * N + x) * 4, v = ((x >> 3) + (y >> 3) + l) & 1 ? 40 : 0;
      layers[i] = 60 + l * 22 + v; layers[i + 1] = 150 - l * 9 + v; layers[i + 2] = 70 + l * 12; layers[i + 3] = 255;
    }
    const arr = new RawTexture2DArray(layers, N, N, L, Constants.TEXTUREFORMAT_RGBA, s, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    arr.name = 'couches_factices'; arr.wrapU = arr.wrapV = Texture.WRAP_ADDRESSMODE;
    const mesh = MeshBuilder.CreateGround('sol_lourd_factice', { width: b.w, height: b.h, subdivisions: 1 }, s);
    mesh.position.y = b.maxY + 0.02;
    mesh.isPickable = false;
    const mat = new ShaderMaterial('sol_lourd_factice', s, { vertexSource: VS_UV, fragmentSource: FS_HEAVY }, {
      attributes: ['position', 'uv'], uniforms: ['worldViewProjection', 'uTime'],
      samplers: ['tSurface', 'tOverlay', 'tGround', 'tLight', 'tLayers']
    });
    mat.setTexture('tSurface', surface); mat.setTexture('tOverlay', overlay); mat.setTexture('tGround', ground);
    mat.setTexture('tLight', light); mat.setTexture('tLayers', arr);
    mesh.material = mat;
    this.extras.add(mesh);
    this.heavy = { mesh, mat, ground, light, groundData, lightData };
  }

  private setParticles(count: number): void {
    if (this.particles && this.particles.count !== count) {
      this.particles.ps.dispose(); this.particles.tex.dispose(); this.particles = null;
    }
    if (count <= 0 || this.particles) return;
    const b = this.board();
    const S = 32, d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = Math.min(1, Math.hypot(x - S / 2 + 0.5, y - S / 2 + 0.5) / (S / 2)), a = Math.round(255 * (1 - r) ** 2), i = (y * S + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = a;
    }
    const tex = RawTexture.CreateRGBATexture(d, S, S, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    tex.name = 'particule_factice';
    const ps = new ParticleSystem(`particules_${count}`, count, this.scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(0, b.maxY, 0);
    ps.minEmitBox = new Vector3(-b.w / 2, 0, -b.h / 2);
    ps.maxEmitBox = new Vector3(b.w / 2, 2, b.h / 2);
    ps.direction1 = new Vector3(-0.3, 1, -0.3);
    ps.direction2 = new Vector3(0.3, 1.5, 0.3);
    ps.minEmitPower = 0.3; ps.maxEmitPower = 0.8;
    ps.minLifeTime = 2; ps.maxLifeTime = 3;
    ps.minSize = 0.15; ps.maxSize = 0.35;
    ps.color1 = new Color4(1, 0.7, 0.3, 0.9); ps.color2 = new Color4(1, 0.9, 0.6, 0.7); ps.colorDead = new Color4(0.4, 0.2, 0.1, 0);
    ps.emitRate = count / 2.5;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.preWarmCycles = 80; ps.preWarmStepOffset = 5;
    ps.start();
    this.particles = { count, ps, tex };
  }

  private setRain(on: boolean): void {
    if (!on) { if (this.rain) { this.dropExtra(this.rain.mesh); this.rain.mat.dispose(); this.rain = null; } return; }
    if (this.rain) { this.rain.mesh.isVisible = true; return; }
    const b = this.board();
    const mesh = MeshBuilder.CreatePlane('pluie_factice', { size: 1 }, this.scene);
    const n = 2400, buf = new Float32Array(n * 16);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      buf[o] = buf[o + 5] = buf[o + 10] = buf[o + 15] = 1;
      buf[o + 12] = (rnd() - 0.5) * b.w; buf[o + 13] = rnd() * 14; buf[o + 14] = (rnd() - 0.5) * b.h;
    }
    mesh.thinInstanceSetBuffer('matrix', buf, 16, true);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    const mat = new ShaderMaterial('pluie_factice', this.scene, { vertexSource: VS_RAIN, fragmentSource: FS_RAIN }, {
      attributes: ['position'], uniforms: ['world', 'viewProjection', 'uTime', 'uBase'], needAlphaBlending: true
    });
    mat.backFaceCulling = false;
    mat.setFloat('uBase', b.minY);
    mesh.material = mat;
    this.extras.add(mesh);
    this.rain = { mesh, mat };
  }

  private setBloom(on: boolean): void {
    if (!on) { if (this.pipeline) { this.pipeline.dispose(); this.pipeline = null; } return; }
    if (this.pipeline) return;
    const p = new DefaultRenderingPipeline('bloom_essai', false, this.scene, [this.scene.activeCamera!]);
    p.fxaaEnabled = false;
    p.imageProcessingEnabled = false;
    p.bloomEnabled = true;
    p.bloomScale = 0.5;
    p.bloomThreshold = 0.6;
    p.bloomWeight = 0.4;
    this.pipeline = p;
  }

  private dropExtra(m: Mesh): void { this.extras.delete(m); m.dispose(); }
}

// ---------- shaders factices (GLSL ES 1.0 ; Babylon les convertit en 3.0 sous WebGL 2) ----------

const VS_UV = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec2 vUV;
void main(void) { vUV = uv; gl_Position = worldViewProjection * vec4(position, 1.0); }`;

const FS_WATER = `precision highp float;
varying vec2 vUV;
uniform float uTime;
void main(void) {
  vec2 p = vUV * vec2(54.0, 30.0);
  float w = 0.5 * sin(p.x * 1.7 + uTime * 1.3) + 0.5 * sin(p.y * 2.3 - uTime * 0.9);
  vec3 c = mix(vec3(0.10, 0.32, 0.45), vec3(0.22, 0.52, 0.62), step(0.35, w));
  gl_FragColor = vec4(c, 1.0);
}`;

/** 5 textures (4 cartes de plateau + tableau de 8 couches), 6 lectures dont 2 dépendantes, toon à 3 bandes. */
const FS_HEAVY = `precision highp float;
precision highp sampler2DArray;
varying vec2 vUV;
uniform float uTime;
uniform sampler2D tSurface;
uniform sampler2D tOverlay;
uniform sampler2D tGround;
uniform sampler2D tLight;
uniform sampler2DArray tLayers;
void main(void) {
  vec4 s = texture2D(tSurface, vUV);
  vec4 o = texture2D(tOverlay, vUV);
  vec4 g = texture2D(tGround, vUV);
  vec4 l = texture2D(tLight, vUV);
  vec2 tuv = vUV * vec2(27.0, 15.0);
  vec3 ca = texture(tLayers, vec3(tuv, floor(s.r * 7.99))).rgb;
  vec3 cb = texture(tLayers, vec3(tuv * 1.37, floor(s.g * 7.99))).rgb;
  vec3 c = mix(ca, cb, s.b) * (0.85 + 0.3 * s.a);
  vec3 n = normalize(vec3(o.g - 0.5, 1.0, o.b - 0.5));
  float ndl = dot(n, normalize(vec3(-0.4, 0.8, -0.4 + 0.1 * sin(uTime * 0.2))));
  float band = 0.55 + 0.25 * step(0.33, ndl) + 0.2 * step(0.66, ndl);
  c *= band * (1.0 - 0.4 * o.r);
  c = mix(c, vec3(0.42, 0.33, 0.22), g.r * 0.5);
  c += l.rgb * 0.15;
  gl_FragColor = vec4(c, 1.0);
}`;

const VS_RAIN = `precision highp float;
attribute vec3 position;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float uTime;
uniform float uBase;
void main(void) {
#include<instancesVertex>
  vec3 b = finalWorld[3].xyz;
  float y = uBase + mod(b.y - uTime * 9.0, 14.0);
  vec3 p = vec3(b.x + position.x * 0.06, y + position.y * 0.7, b.z + position.x * 0.06);
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FS_RAIN = `precision highp float;
void main(void) { gl_FragColor = vec4(0.75, 0.82, 0.95, 0.35); }`;
