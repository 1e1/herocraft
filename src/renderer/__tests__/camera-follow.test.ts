/**
 * [SPEC-SYS-001] Caméra du jeu (`camera-follow.ts`) : angle fixe, suivi avec zone morte et lissage, cible bornée,
 * vue de repérage, plusieurs points d'intérêt (barycentre et dézoom). Plateau 72×40 par défaut.
 */
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
  CANONICAL_VIEW, CameraPose, DEFAULT_FOLLOW_SETTINGS, FollowCamera, HERO_DISPLAY_HEIGHT, V3,
  onScreen, projectNdc, tilePixels, unprojectToPlane
} from '../camera-follow';
import { applyCameraPose, createDioramaCamera } from '../camera';
import { CAMERA_ALPHA, CAMERA_BETA, DEFAULT_SHADOW_DIRECTION } from '../../core/dressing/occlusion';
import { MAP_CONFIG } from '../../core/types';

const ASPECT = 16 / 9;
const DT = 1 / 60;
const board = { width: MAP_CONFIG.WIDTH, height: MAP_CONFIG.HEIGHT, groundY: 0 };
const at = (x: number, z: number, y = 0): V3 => ({ x, y, z });
/** Fait tourner le contrôleur `seconds` secondes sur des points fixes. */
function settle(cam: FollowCamera, pois: V3[], seconds = 6): CameraPose {
  let p = cam.update(DT, pois, ASPECT);
  for (let t = DT; t < seconds; t += DT) p = cam.update(DT, pois, ASPECT);
  return p;
}
/** Sol visible au milieu des bords gauche, droit, bas de l'écran, et à la hauteur `topNdc` en haut. */
const edgeGround = (p: CameraPose) => [[-1, 0], [1, 0], [0, -1], [0, DEFAULT_FOLLOW_SETTINGS.topNdc]].map(([x, y]) => unprojectToPlane(p, x, y, p.target.y, ASPECT)!);

describe('[SPEC-SYS-001] témoin : l’angle de la caméra ne change jamais', () => {
  it('angle canonique = angles de l’ombre de caméra du cœur ([SPEC-DRS-002])', () => {
    expect(CANONICAL_VIEW.alpha).toBe(CAMERA_ALPHA);
    expect(CANONICAL_VIEW.beta).toBe(CAMERA_BETA);
    expect(CANONICAL_VIEW.alpha).toBeCloseTo(-Math.PI / 2.3, 12);
    expect(CANONICAL_VIEW.beta).toBeCloseTo(Math.PI / 3.2, 12);
    expect(DEFAULT_SHADOW_DIRECTION.dx).toBeCloseTo(-Math.cos(CANONICAL_VIEW.alpha), 12);
    expect(DEFAULT_SHADOW_DIRECTION.dy).toBeCloseTo(Math.sin(CANONICAL_VIEW.alpha), 12);
  });

  it('suivi, repérage, plusieurs héros, sauts, bascules : chaque pose porte alpha et beta canoniques', () => {
    const cam = new FollowCamera(board);
    let n = 0;
    const check = (p: CameraPose) => { expect(p.alpha).toBe(CANONICAL_VIEW.alpha); expect(p.beta).toBe(CANONICAL_VIEW.beta); n++; };
    check(cam.reset([at(-30, 15)], ASPECT));
    let x = -30, z = 15;
    for (let i = 0; i < 600; i++) {
      x += Math.sin(i / 17) * 0.4; z -= Math.cos(i / 23) * 0.3;
      const pois = i % 200 < 100 ? [at(x, z)] : [at(x, z), at(-x, -z, 1), at(0, z / 2)];
      if (i % 150 === 0) cam.toggleView();
      check(cam.update(DT, pois, i % 3 === 0 ? 4 / 3 : ASPECT));
    }
    check(cam.update(DT, [], ASPECT));
    check(cam.reset([at(35, -19)], ASPECT));
    expect(n).toBe(603);
  });
});

describe('[SPEC-SYS-001] vue de suivi (défaut)', () => {
  it('zoom moyen : ≈ 46 px par tuile en 1920×1080, cible sur le héros au chargement', () => {
    const cam = new FollowCamera(board);
    expect(cam.view).toBe('suivi');
    const p = cam.reset([at(0, 0)], ASPECT);
    expect(p.radius).toBe(DEFAULT_FOLLOW_SETTINGS.followRadius);
    expect(tilePixels(p)).toBeGreaterThan(44);
    expect(tilePixels(p)).toBeLessThan(48);
    expect([p.target.x, p.target.z]).toEqual([0, 0]);
  });

  it('zone morte : un pas dans le carré ne déplace pas la caméra ; au-delà, elle suit à la distance de la zone morte', () => {
    const dz = DEFAULT_FOLLOW_SETTINGS.deadZone;
    const cam = new FollowCamera(board);
    cam.reset([at(0, 0)], ASPECT);
    const still = settle(cam, [at(dz - 0.5, -(dz - 0.5))]);
    expect(still.target.x).toBeCloseTo(0, 9);
    expect(still.target.z).toBeCloseTo(0, 9);
    const moved = settle(cam, [at(10, 0)]);
    expect(moved.target.x).toBeCloseTo(10 - dz, 3);
    expect(moved.target.z).toBeCloseTo(0, 3); // le héros est revenu en z = 0, dans le carré : pas de mouvement en z
  });

  it('lissage : après un saut, la cible glisse (pas de coupe) et arrive en quelques secondes', () => {
    const cam = new FollowCamera(board);
    cam.reset([at(0, 0)], ASPECT);
    const first = cam.update(DT, [at(15, 0)], ASPECT);
    expect(first.target.x).toBeGreaterThan(0);
    expect(first.target.x).toBeLessThan(1);
    const half = settle(cam, [at(15, 0)], 0.6);
    expect(half.target.x).toBeGreaterThan(5);
    expect(half.target.x).toBeLessThan(15 - DEFAULT_FOLLOW_SETTINGS.deadZone);
    expect(settle(cam, [at(15, 0)], 4).target.x).toBeCloseTo(15 - DEFAULT_FOLLOW_SETTINGS.deadZone, 3);
  });

  it('bornée : héros près du milieu d’un bord, le vide visible au-delà du bord reste ≤ la marge tolérée', () => {
    const m = DEFAULT_FOLLOW_SETTINGS.voidMargin;
    const hw = board.width / 2, hh = board.height / 2;
    for (const hero of [at(-(hw - 2), 0), at(hw - 2, 0), at(0, -(hh - 2)), at(0, hh - 2)]) {
      const p = new FollowCamera(board).reset([hero], ASPECT);
      for (const g of edgeGround(p)) {
        expect(Math.abs(g.x)).toBeLessThanOrEqual(hw + m + 1e-6);
        expect(Math.abs(g.z)).toBeLessThanOrEqual(hh + m + 1e-6);
      }
      expect(onScreen(p, hero, ASPECT)).toBe(true);
      expect(onScreen(p, { ...hero, y: HERO_DISPLAY_HEIGHT }, ASPECT)).toBe(true);
      // la caméra a été retenue vers l'intérieur
      expect(Math.hypot(p.target.x - hero.x, p.target.z - hero.z)).toBeGreaterThan(3);
    }
  });

  it('dans un coin, le héros prime sur la borne : il reste dans le cadre, la cible reste retenue vers l’intérieur', () => {
    const hw = board.width / 2, hh = board.height / 2;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const hero = at(sx * (hw - 1), sz * (hh - 1));
      const p = new FollowCamera(board).reset([hero], ASPECT);
      expect(onScreen(p, hero, ASPECT)).toBe(true);
      expect(onScreen(p, { ...hero, y: HERO_DISPLAY_HEIGHT }, ASPECT)).toBe(true);
      expect(Math.hypot(p.target.x - hero.x, p.target.z - hero.z)).toBeGreaterThan(3);
    }
  });

  it('sans point d’intérêt : centre du plateau', () => {
    const p = new FollowCamera(board).reset([], ASPECT);
    expect([p.target.x, p.target.z]).toEqual([0, 0]);
  });
});

describe('[SPEC-SYS-001] vue de repérage (plateau entier à la demande)', () => {
  it('bascule : tout le plateau dans le cadre, cible au centre ; retour au zoom moyen sur le héros', () => {
    const cam = new FollowCamera(board);
    cam.reset([at(20, 10)], ASPECT);
    expect(cam.toggleView()).toBe('reperage');
    const p = settle(cam, [at(20, 10)]);
    expect(p.radius).toBeCloseTo(cam.overviewRadius(ASPECT), 3);
    expect(p.radius).toBeGreaterThan(DEFAULT_FOLLOW_SETTINGS.followRadius);
    expect(Math.hypot(p.target.x, p.target.z)).toBeLessThan(1e-3);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      expect(onScreen(p, at(sx * board.width / 2, sz * board.height / 2), ASPECT)).toBe(true);
    }
    expect(cam.toggleView()).toBe('suivi');
    const back = settle(cam, [at(20, 10)]);
    expect(back.radius).toBeCloseTo(DEFAULT_FOLLOW_SETTINGS.followRadius, 3);
  });

  it('le rayon de la vue entière suit la taille du plateau', () => {
    const small = new FollowCamera({ width: 54, height: 30, groundY: 0 }).overviewRadius(ASPECT);
    const large = new FollowCamera(board).overviewRadius(ASPECT);
    expect(large).toBeGreaterThan(small * 1.2);
  });
});

describe('[SPEC-SYS-001] plusieurs points d’intérêt : barycentre et dézoom', () => {
  it('deux héros éloignés : dézoom jusqu’à les cadrer tous les deux, pieds et têtes', () => {
    const heroes = [at(-24, 6), at(20, -8)];
    const cam = new FollowCamera(board);
    const p = cam.reset(heroes, ASPECT);
    expect(p.radius).toBeGreaterThan(DEFAULT_FOLLOW_SETTINGS.followRadius);
    expect(p.radius).toBeLessThan(cam.overviewRadius(ASPECT));
    for (const h of heroes) {
      expect(onScreen(p, h, ASPECT)).toBe(true);
      expect(onScreen(p, { ...h, y: HERO_DISPLAY_HEIGHT }, ASPECT)).toBe(true);
    }
    expect(p.target.x).toBeCloseTo(-2, 6); // barycentre (zone morte centrée dessus au recalage), dans les bornes
    expect(p.target.z).toBeCloseTo(-1, 6);
  });

  it('deux héros proches : le zoom moyen suffit, pas de dézoom', () => {
    const p = new FollowCamera(board).reset([at(0, 0), at(3, 1)], ASPECT);
    expect(p.radius).toBe(DEFAULT_FOLLOW_SETTINGS.followRadius);
  });

  it('héros aux quatre coins : dézoom plafonné à la vue entière', () => {
    const hw = board.width / 2 - 1, hh = board.height / 2 - 1;
    const heroes = [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
    const cam = new FollowCamera(board);
    const p = cam.reset(heroes, ASPECT);
    expect(p.radius).toBeCloseTo(cam.overviewRadius(ASPECT), 6);
  });

  it('un héros qui s’éloigne fait dézoomer progressivement (lissé), sans changer l’angle', () => {
    const cam = new FollowCamera(board);
    cam.reset([at(-30, 0), at(-28, 0)], ASPECT);
    const radii: number[] = [];
    for (let i = 0; i < 240; i++) radii.push(cam.update(DT, [at(-30, 0), at(-28 + i * 0.25, 0)], ASPECT).radius);
    expect(radii[radii.length - 1]).toBeGreaterThan(DEFAULT_FOLLOW_SETTINGS.followRadius);
    for (let i = 1; i < radii.length; i++) expect(Math.abs(radii[i] - radii[i - 1])).toBeLessThan(1);
  });
});

describe('projection du contrôleur = projection de l’ArcRotateCamera Babylon', () => {
  it('mêmes coordonnées écran pour quelques points (NullEngine)', () => {
    const engine = new NullEngine({ renderWidth: 1600, renderHeight: 900, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 });
    const scene = new Scene(engine);
    const camera = createDioramaCamera(scene);
    const pose = new FollowCamera(board).reset([at(-12, 7, 1.3)], engine.getAspectRatio(camera));
    applyCameraPose(camera, pose);
    const vp = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));
    for (const q of [at(-12, 7, 1.3), at(0, 0), at(-20, 12, 2), at(-5, 2, 0.5)]) {
      const ours = projectNdc(pose, q, engine.getAspectRatio(camera))!;
      const bab = Vector3.TransformCoordinates(new Vector3(q.x, q.y, q.z), vp);
      expect(ours.x).toBeCloseTo(bab.x, 6);
      expect(ours.y).toBeCloseTo(bab.y, 6);
    }
    engine.dispose();
  });
});
