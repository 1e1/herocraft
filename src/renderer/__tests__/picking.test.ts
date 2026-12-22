/**
 * Le clic sur le plateau (`DioramaScene.pickGridCoordinates` → `scene.pick`) ne touche quelque chose
 * que si le module `@babylonjs/core/Culling/ray` a été chargé pour son effet de bord. Ce témoin charge
 * `diorama-scene` comme l'application, sans importer `Ray` lui-même, et vérifie qu'un rayon tiré
 * à la verticale d'une tuile connue touche le terrain, sur cette tuile.
 */
import { afterAll, describe, expect, it } from 'vitest';
import '../diorama-scene';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MapGenerator } from '../../core/generator/map-generator';
import { DEFAULT_SURFACE_OPTIONS, tileToWorld, worldToTileIndex } from '../../core/terrain/surface';
import { TerrainMeshBuilder } from '../terrain-mesh';

const engine = new NullEngine();
afterAll(() => engine.dispose());

describe('clic sur le plateau', () => {
  it('scene.pick au centre de l’écran, caméra à la verticale d’une tuile, touche le terrain sur cette tuile', () => {
    const map = MapGenerator.generate({ seed: 's0' });
    const scene = new Scene(engine);
    const terrain = TerrainMeshBuilder.createTerrainMesh(scene, map, 'BOTW_DIORAMA', DEFAULT_SURFACE_OPTIONS);
    const tile = { x: 20, y: 12 };
    const w = tileToWorld(map, tile.x, tile.y);
    const camera = new TargetCamera('cam', new Vector3(w.x, 200, w.z), scene);
    camera.setTarget(new Vector3(w.x, 0, w.z + 1e-4));
    scene.activeCamera = camera;
    camera.computeWorldMatrix();
    scene.render();

    const pick = scene.pick(engine.getRenderWidth() / 2, engine.getRenderHeight() / 2);
    expect(pick.hit).toBe(true);
    expect(pick.pickedMesh === terrain || pick.pickedMesh?.isDescendantOf(terrain)).toBe(true);
    expect(worldToTileIndex(map, pick.pickedPoint!.x, pick.pickedPoint!.z)).toEqual(tile);
    scene.dispose();
  });
});
