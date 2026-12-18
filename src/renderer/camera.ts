/**
 * [SPEC-SYS-001] Caméra du diorama : vue canonique fixe.
 * Le contrôle libre (orbite, zoom) n'existe que derrière une option de débogage, désactivée par défaut.
 */
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Vue canonique : grille 54×30 cadrée en 16:9. */
export const CANONICAL_VIEW = Object.freeze({
  alpha: -Math.PI / 2.3, // angle horizontal
  beta: Math.PI / 3.2,   // plongée ~56°
  radius: 46,
  target: Object.freeze({ x: 0, y: 0.8, z: 0 })
});

/** Option de débogage « caméra libre » : désactivée par défaut. */
export const DEBUG_FREE_CAMERA_DEFAULT = false;

export function createDioramaCamera(scene: Scene): ArcRotateCamera {
  const t = CANONICAL_VIEW.target;
  const camera = new ArcRotateCamera(
    'diorama_camera',
    CANONICAL_VIEW.alpha,
    CANONICAL_VIEW.beta,
    CANONICAL_VIEW.radius,
    new Vector3(t.x, t.y, t.z),
    scene
  );
  // Bornes utiles seulement en mode caméra libre.
  camera.lowerRadiusLimit = 15;
  camera.upperRadiusLimit = 85;
  camera.lowerBetaLimit = 0.2;
  camera.upperBetaLimit = Math.PI / 2.1;
  return camera;
}

export function resetToCanonicalView(camera: ArcRotateCamera): void {
  const t = CANONICAL_VIEW.target;
  camera.alpha = CANONICAL_VIEW.alpha;
  camera.beta = CANONICAL_VIEW.beta;
  camera.radius = CANONICAL_VIEW.radius;
  camera.target.set(t.x, t.y, t.z);
}

/** Active ou coupe le contrôle libre ; le couper ramène la vue canonique. */
export function setFreeCamera(camera: ArcRotateCamera, canvas: HTMLCanvasElement | null, enabled: boolean): void {
  if (enabled && canvas) {
    camera.attachControl(canvas, true);
  } else {
    camera.detachControl();
    resetToCanonicalView(camera);
  }
}
