/**
 * [SPEC-SYS-001] Caméra du diorama : angle fixe (`CANONICAL_VIEW`), cible et rayon pilotés par le contrôleur
 * pur `camera-follow.ts` (vue de suivi par défaut, vue de repérage à la demande).
 * Le contrôle libre (orbite, zoom) n'existe que derrière une option de débogage, désactivée par défaut.
 */
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CANONICAL_VIEW, CameraPose } from './camera-follow';

export { CANONICAL_VIEW };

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
  // Bornes utiles seulement en mode caméra libre (le rayon maximal suit la vue entière du plateau).
  camera.lowerRadiusLimit = 15;
  camera.upperRadiusLimit = 85;
  camera.lowerBetaLimit = 0.2;
  camera.upperBetaLimit = Math.PI / 2.1;
  return camera;
}

/** Vue canonique fixe (outils et bancs d'essai qui n'activent pas la caméra de suivi). */
export function applyCanonicalView(camera: ArcRotateCamera): void {
  applyCameraPose(camera, CANONICAL_VIEW);
}

/** Applique une pose du contrôleur (angle canonique, cible et rayon). */
export function applyCameraPose(camera: ArcRotateCamera, pose: CameraPose): void {
  camera.alpha = pose.alpha;
  camera.beta = pose.beta;
  camera.radius = pose.radius;
  camera.target.set(pose.target.x, pose.target.y, pose.target.z);
}

/**
 * Active ou coupe le contrôle libre (débogage). Le couper ramène aussitôt l'angle canonique ; la cible et le
 * rayon sont replacés par le contrôleur de suivi à l'image suivante.
 */
export function setFreeCamera(camera: ArcRotateCamera, canvas: HTMLCanvasElement | null, enabled: boolean): void {
  if (enabled && canvas) {
    camera.attachControl(canvas, true);
  } else {
    camera.detachControl();
    camera.alpha = CANONICAL_VIEW.alpha;
    camera.beta = CANONICAL_VIEW.beta;
  }
}
