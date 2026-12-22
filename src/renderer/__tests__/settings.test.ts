/// <reference types="vite/client" />
/**
 * H2 — B4 (un seul réglage) et B5 (caméra fixe par défaut).
 * Les sources sont lues via `import.meta.glob(..., ?raw)` (pas de @types/node dans le projet).
 */
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { CANONICAL_VIEW, DEBUG_FREE_CAMERA_DEFAULT, createDioramaCamera, setFreeCamera } from '../camera';

const rawRenderer = import.meta.glob('../*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const rendererSources = Object.entries(rawRenderer).map(([path, src]) => ({ f: path.replace('../', ''), src }));
const mainSource = (Object.values(import.meta.glob('../../main.ts', { query: '?raw', import: 'default', eager: true })) as string[])[0];

describe('B4 — une seule échelle et un seul défaut de paliers', () => {
  it('aucun 3.5 ni défaut de 7 paliers dans src/renderer', () => {
    expect(rendererSources.map(s => s.f)).toEqual(expect.arrayContaining(['terrain-mesh.ts', 'props-mesh.ts', 'building-renderer.ts', 'diorama-scene.ts']));
    for (const { f, src } of rendererSources) {
      expect(src, f).not.toMatch(/(^|[^0-9.])3\.5(?![0-9])/);
      expect(src, f).not.toMatch(/terraceSteps\s*(=|:)\s*7\b/);
      expect(src, f).not.toMatch(/heightScale\s*=\s*3\.8/);
    }
  });

  it('main.ts lit le défaut de paliers dans le cœur', () => {
    const main = mainSource;
    expect(main).toMatch(/terraceSteps:\s*DEFAULT_TERRACE_STEPS/);
  });
});

describe('B5 — caméra diorama fixe', () => {
  it('vue canonique sans contrôle attaché par défaut, contrôle libre seulement sur option', () => {
    expect(DEBUG_FREE_CAMERA_DEFAULT).toBe(false);
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const cam = createDioramaCamera(scene);
    expect(cam.alpha).toBeCloseTo(CANONICAL_VIEW.alpha, 12);
    expect(cam.beta).toBeCloseTo(CANONICAL_VIEW.beta, 12);
    expect(cam.radius).toBe(CANONICAL_VIEW.radius);
    expect(CANONICAL_VIEW.alpha).toBeCloseTo(-Math.PI / 2.3, 12);
    expect(CANONICAL_VIEW.beta).toBeCloseTo(Math.PI / 3.2, 12);
    expect(CANONICAL_VIEW.radius).toBe(46);
    expect(cam.inputs.attachedToElement).toBe(false);
    // désactiver l'option ramène la vue canonique
    cam.alpha = 0.3;
    setFreeCamera(cam, null, false);
    expect(cam.inputs.attachedToElement).toBe(false);
    expect(cam.alpha).toBeCloseTo(CANONICAL_VIEW.alpha, 12);
    engine.dispose();
  });

  it('diorama-scene n’attache pas la caméra en dehors de setFreeCamera ; lil-gui expose l’option désactivée', () => {
    const scene = rendererSources.find(s => s.f === 'diorama-scene.ts')!.src;
    expect(scene).not.toMatch(/attachControl/);
    const cam = rendererSources.find(s => s.f === 'camera.ts')!.src;
    expect((cam.match(/attachControl\(/g) ?? []).length).toBe(1);
    const main = mainSource;
    expect(main).toMatch(/debugFreeCamera:\s*DEBUG_FREE_CAMERA_DEFAULT/);
    expect(main).toMatch(/add\(state,\s*'debugFreeCamera'\)/);
  });

  it('[SPEC-SYS-001] le jeu active la caméra de suivi ; la touche V et le bouton du panneau basculent la vue de repérage', () => {
    const main = mainSource;
    expect(main).toMatch(/new DioramaScene\(canvas,\s*\{\s*followCamera:\s*true\s*\}\)/);
    expect(main).toMatch(/evt\.key === 'v' \|\| evt\.key === 'V'\) state\.toggleOverview\(\)/);
    expect(main).toMatch(/add\(state,\s*'toggleOverview'\)/);
    // la caméra n'est écrite que par le contrôleur (angle canonique) ou par la caméra libre de débogage
    const scene = rendererSources.find(s => s.f === 'diorama-scene.ts')!.src;
    expect(scene).not.toMatch(/camera\.(alpha|beta)\s*=/);
  });
});
