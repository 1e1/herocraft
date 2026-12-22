/**
 * [SPEC-MAP-003] Héros affiché par un personnage du kit (KayKit Adventurers, Knight, CC0).
 *
 * Chargé une fois, tous ses sous-maillages fusionnés en UN maillage skinné (un matériau, un draw call) :
 * - les parties skinnées sont concaténées telles quelles (même squelette, même matériau) ;
 * - les accessoires rigides accrochés à un nœud d'os (bouclier, épée, casque, cape) deviennent des
 *   sommets pondérés à 1 sur cet os. Leur position de liaison est calculée numériquement à la pose
 *   courante : v_liaison = v_monde · W_fusion⁻¹ · F_os⁻¹, où F_os est la matrice de skinning que le
 *   moteur appliquera ; le sommet suit donc l'os exactement comme l'accessoire le suivait.
 * [SPEC-MAP-003] Animations gardées : `HERO_ANIMATIONS` (repos et allures, `core/movement/gait.ts`) ; les autres
 * sont jetées (et retirées de l'asset distribué). Toutes partagent le squelette du maillage fusionné : les
 * accessoires, liés à leur os, suivent n'importe laquelle.
 *
 * Pilotage (`animate`) : tous les groupes sont démarrés puis mis EN PAUSE, et chaque image impose poids et image
 * (`goToFrame(image, true)`) ; le mélange pondéré se fait au rendu suivant. Deux pièges de Babylon évités :
 * - `speedRatio = 0` au lieu de la pause : le moteur ramène le groupe à son image de départ à chaque rendu et la
 *   mélange à l'image demandée (jambes à demi-amplitude, pieds qui glissent) ;
 * - `goToFrame` sur un groupe de poids nul : le mélange des quaternions divise 0 par 0 et les os passent en NaN.
 * Tant que personne n'appelle `animate` (outils, bancs d'essai), le repos est joué normalement.
 *
 * Affiché à HERO_DISPLAY_HEIGHT de haut, base locale à y = 0 : `root.position` se pose sur
 * `footprintBaseY` au centre de l'empreinte 2×2 (l'empreinte de collision reste 2×2).
 */
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Node } from '@babylonjs/core/node';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { HERO_ANIMATIONS, HERO_DISPLAY_HEIGHT, IDLE, type GaitFrame } from '../core/movement/gait';

/** Hauteur affichée du héros : source unique dans `core/movement/gait.ts` (re-exportée ici pour les outils). */
export { HERO_DISPLAY_HEIGHT };
/** Orientation du personnage (rotation Y du nœud) : de face pour la caméra canonique. */
export const HERO_FACING_Y = Math.PI;
/** Chemin de l'asset, relatif à la base du document. */
export const HERO_CHARACTER_PATH = 'characters/knight.glb';

export interface MergeReport {
  /** Sous-maillages d'origine fusionnés (skinnés puis rigides). */
  parts: { name: string; vertices: number; skinned: boolean; bone?: string }[];
  vertices: number;
  triangles: number;
}

export interface HeroCharacter {
  /** Nœud à placer : base du personnage à y = 0 local. */
  root: Mesh;
  /** Le seul maillage rendu. */
  mesh: Mesh;
  skeleton: Skeleton;
  idle: AnimationGroup | null;
  /** Animations gardées (`HERO_ANIMATIONS` présentes dans l'asset), par nom. */
  groups: ReadonlyMap<string, AnimationGroup>;
  /** Impose poids et phases (0..1) des animations pour la prochaine image (voir l'en-tête). */
  animate(frame: GaitFrame): void;
  report: MergeReport;
  dispose(): void;
}

/** Poids en dessous duquel un groupe n'est pas posé (jamais de `goToFrame` à poids nul). */
export const MIN_ANIMATION_WEIGHT = 1e-4;

/** Source du GLB : URL (navigateur) ou octets (tests sous NullEngine, sans fetch). */
export type CharacterSource = string | ArrayBufferView;

const tmpV = new Vector3();

/** Nœud d'os le plus proche en remontant les parents. */
function boneOf(node: Node | null, skeleton: Skeleton): { index: number; name: string } | null {
  for (let n: Node | null = node; n; n = n.parent) {
    const bone = skeleton.bones.find(b => b.getTransformNode() === n);
    if (bone) return { index: bone.getIndex(), name: bone.name };
  }
  return null;
}

/**
 * Fusionne les maillages visibles d'un personnage en un seul maillage skinné.
 * Exige : un squelette commun, un matériau commun, les parties skinnées sous un même parent.
 * Lève une erreur sinon (l'appelant se replie).
 */
export function mergeCharacter(scene: Scene, meshes: AbstractMesh[], name = 'hero_character_mesh'): { mesh: Mesh; report: MergeReport } {
  const parts = meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0);
  const skinned = parts.filter(m => !!m.skeleton);
  const rigid = parts.filter(m => !m.skeleton);
  if (skinned.length === 0) throw new Error('aucun sous-maillage skinné');
  const skeleton = skinned[0].skeleton!;
  const parent = skinned[0].parent;
  const material = skinned[0].material;
  for (const m of parts) {
    if (m.material !== material) throw new Error(`matériau différent : ${m.name}`);
    if (m.skeleton && (m.skeleton !== skeleton || m.parent !== parent)) throw new Error(`squelette ou parent différent : ${m.name}`);
  }
  const ref = skinned[0];

  // Pose courante figée : nœuds, os, matrices de skinning.
  for (const m of parts) m.computeWorldMatrix(true);
  skeleton.prepare(true);
  const boneMats = skeleton.getTransformMatrices(ref);
  const refWorldInv = ref.computeWorldMatrix(true).clone().invert();

  const influencers = Math.max(4, ...skinned.map(m => m.numBoneInfluencers));
  if (influencers > 4) throw new Error(`${influencers} influences par sommet non gérées`);

  const report: MergeReport = { parts: [], vertices: 0, triangles: 0 };
  const datas: VertexData[] = [];
  for (const m of skinned) {
    const vd = VertexData.ExtractFromMesh(m, true, true);
    if (!vd.matricesIndices || !vd.matricesWeights) throw new Error(`poids d'os absents : ${m.name}`);
    if (m.position.lengthSquared() > 1e-12 || (m.rotationQuaternion && Math.abs(m.rotationQuaternion.w) < 1 - 1e-9)) {
      // Les parties skinnées partagent la transformation de `ref` (vérifié sur l'asset) ; sinon on refuse.
      if (!m.computeWorldMatrix(true).equalsWithEpsilon(ref.computeWorldMatrix(true), 1e-6)) throw new Error(`transformation différente : ${m.name}`);
    }
    datas.push(vd);
    report.parts.push({ name: m.name, vertices: m.getTotalVertices(), skinned: true });
  }
  for (const m of rigid) {
    const bone = boneOf(m.parent, skeleton);
    if (!bone) throw new Error(`accessoire sans os : ${m.name}`);
    // v_liaison = v_local · W_accessoire · W_fusion⁻¹ · F_os⁻¹
    const boneInv = Matrix.FromArray(boneMats, bone.index * 16).invert();
    const toBind = m.computeWorldMatrix(true).multiply(refWorldInv).multiply(boneInv);
    const src = VertexData.ExtractFromMesh(m, true, true);
    const pos = src.positions!;
    const nrm = src.normals;
    const n = pos.length / 3;
    const positions = new Array<number>(pos.length);
    const normals = nrm ? new Array<number>(nrm.length) : null;
    for (let i = 0; i < n; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], toBind, tmpV);
      positions[i * 3] = tmpV.x; positions[i * 3 + 1] = tmpV.y; positions[i * 3 + 2] = tmpV.z;
      if (nrm && normals) {
        Vector3.TransformNormalFromFloatsToRef(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], toBind, tmpV);
        tmpV.normalize();
        normals[i * 3] = tmpV.x; normals[i * 3 + 1] = tmpV.y; normals[i * 3 + 2] = tmpV.z;
      }
    }
    // Normales : transformées par la même matrice, renormalisées (toBind est une similitude ici).
    const indices = Array.from(src.indices!);
    if (toBind.determinant() < 0) for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2], indices[t + 1]];
    const vd = new VertexData();
    vd.positions = positions;
    if (normals) vd.normals = normals;
    if (src.uvs) vd.uvs = src.uvs;
    vd.indices = indices;
    vd.matricesIndices = new Array<number>(n * 4).fill(0);
    vd.matricesWeights = new Array<number>(n * 4).fill(0);
    for (let i = 0; i < n; i++) { vd.matricesIndices[i * 4] = bone.index; vd.matricesWeights[i * 4] = 1; }
    datas.push(vd);
    report.parts.push({ name: m.name, vertices: n, skinned: false, bone: bone.name });
  }

  const merged = datas[0];
  merged.merge(datas.slice(1), true);
  const out = new Mesh(name, scene);
  merged.applyToMesh(out, false);
  out.parent = parent;
  if (ref.rotationQuaternion) out.rotationQuaternion = ref.rotationQuaternion.clone();
  else out.rotation.copyFrom(ref.rotation);
  out.position.copyFrom(ref.position);
  out.scaling.copyFrom(ref.scaling);
  out.material = material;
  out.skeleton = skeleton;
  out.numBoneInfluencers = influencers;
  for (const m of parts) m.dispose(false, false);
  report.vertices = out.getTotalVertices();
  report.triangles = out.getTotalIndices() / 3;
  return { mesh: out, report };
}

/** Boîte monde du maillage skinné à la pose courante (skinning CPU). */
export function skinnedWorldBounds(mesh: Mesh): { min: Vector3; max: Vector3 } {
  mesh.computeWorldMatrix(true);
  mesh.skeleton?.prepare(true);
  mesh.refreshBoundingInfo({ applySkeleton: true });
  const bb = mesh.getBoundingInfo().boundingBox;
  return { min: bb.minimumWorld.clone(), max: bb.maximumWorld.clone() };
}

/**
 * Charge le personnage, fusionne, met à l'échelle (HERO_DISPLAY_HEIGHT à la pose de repos) et
 * pose sa base en y = 0 du nœud `root`. Lève une erreur en cas d'échec ; rien ne reste dans la scène.
 */
export async function loadHeroCharacter(scene: Scene, source: CharacterSource): Promise<HeroCharacter> {
  // Chargeur glTF 2.0 importé à la demande : il ne pèse pas sur le premier affichage.
  await Promise.all([import('@babylonjs/loaders/glTF/glTFFileLoader'), import('@babylonjs/loaders/glTF/2.0')]);
  const container = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
  try {
    container.addAllToScene();
    const gltfRoot = container.meshes.find(m => m.name === '__root__') ?? container.meshes[0];
    if (!gltfRoot) throw new Error('GLB vide');
    for (const g of container.animationGroups) g.stop();
    const idle = container.animationGroups.find(g => g.name === IDLE) ?? container.animationGroups.find(g => /^idle$/i.test(g.name)) ?? null;
    const kept = new Set<string>(HERO_ANIMATIONS);
    for (const g of [...container.animationGroups]) if (g !== idle && !kept.has(g.name)) g.dispose();
    const groups = new Map<string, AnimationGroup>();
    for (const g of container.animationGroups) if (g === idle || kept.has(g.name)) groups.set(g.name, g);

    const root = new Mesh('hero_character', scene);
    gltfRoot.parent = root;
    // Pose de repos, image 0 : c'est elle qui fixe la hauteur et la base.
    if (idle) { idle.start(true); idle.goToFrame(idle.from); idle.pause(); }
    root.computeWorldMatrix(true);
    for (const n of container.transformNodes) n.computeWorldMatrix(true);
    const { mesh, report } = mergeCharacter(scene, container.meshes.filter(m => m !== gltfRoot));
    const skeleton = mesh.skeleton!;

    let b = skinnedWorldBounds(mesh);
    const k = HERO_DISPLAY_HEIGHT / (b.max.y - b.min.y);
    gltfRoot.scaling.scaleInPlace(k);
    gltfRoot.position.scaleInPlace(k);
    for (const n of container.transformNodes) n.computeWorldMatrix(true);
    b = skinnedWorldBounds(mesh);
    gltfRoot.position.y -= b.min.y;
    // Centre horizontal de la silhouette sur l'origine du nœud.
    gltfRoot.position.x -= (b.min.x + b.max.x) / 2;
    gltfRoot.position.z -= (b.min.z + b.max.z) / 2;
    for (const n of container.transformNodes) n.computeWorldMatrix(true);
    // Face à la caméra canonique (qui regarde vers +z) : sinon on ne voit que la cape.
    root.rotation.y = HERO_FACING_Y;
    root.computeWorldMatrix(true);
    for (const n of container.transformNodes) n.computeWorldMatrix(true);
    mesh.refreshBoundingInfo({ applySkeleton: true });
    // Le personnage bouge peu à l'arrêt : la boîte de liaison suffit au culling, élargie par sécurité.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    gltfRoot.isPickable = false;
    root.isPickable = false;
    // Allures démarrées puis en pause (poids nul : sans effet) ; le repos joue seul jusqu'au premier `animate`.
    for (const g of groups.values()) if (g !== idle) { g.start(true); g.pause(); g.weight = 0; }
    idle?.play(true);

    let driven = false;
    const animate = (frame: GaitFrame) => {
      if (!driven) { driven = true; for (const g of groups.values()) g.pause(); }
      for (const [name, g] of groups) {
        const w = frame.weights[name] ?? 0;
        if (w < MIN_ANIMATION_WEIGHT) { g.weight = 0; continue; }
        g.weight = w;
        const phase = frame.phases[name] ?? 0;
        g.goToFrame(g.from + (phase - Math.floor(phase)) * (g.to - g.from), true);
      }
    };

    return {
      root, mesh, skeleton, idle, groups, animate, report,
      dispose: () => { container.dispose(); root.dispose(); mesh.dispose(); }
    };
  } catch (e) {
    container.dispose();
    throw e;
  }
}

/** Nœuds de transformation d'un personnage (pour les tests). */
export function characterNodes(root: TransformNode): TransformNode[] {
  return root.getDescendants(false).filter((n): n is TransformNode => n instanceof TransformNode);
}
