/**
 * MAQUETTE mouvement — lecture d'un GLB comme une DONNÉE (JSON + binaire), sans moteur.
 *
 * Sert à la sonde des animations : cinématique directe du squelette à un instant donné et boîte du
 * personnage à la pose de repos (sommets skinnés + accessoires rigides), pour convertir les unités du
 * modèle en tuiles (héros affiché à 2,5 tuiles de haut). Rien du fichier n'est exécuté.
 */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Matrice 4×4 en colonnes (convention glTF). */
export type Mat4 = Float64Array;

export interface Gltf { json: any; bin: Uint8Array }

export function parseGlb(buf: Uint8Array): Gltf {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error('pas un GLB v2');
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('premier bloc non JSON');
  const json = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
  const b = 20 + jsonLen;
  const binLen = dv.getUint32(b, true);
  if (dv.getUint32(b + 4, true) !== 0x004e4942) throw new Error('second bloc non BIN');
  return { json, bin: buf.subarray(b + 8, b + 8 + binLen) };
}

const NCOMP: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Valeurs d'un accessor, à plat (normalisées si `normalized`). */
export function readAccessor(g: Gltf, index: number): { data: number[]; n: number; comps: number } {
  const a = g.json.accessors[index];
  const v = g.json.bufferViews[a.bufferView];
  const comps = NCOMP[a.type];
  const size = ({ 5126: 4, 5125: 4, 5123: 2, 5121: 1, 5122: 2, 5120: 1 } as Record<number, number>)[a.componentType];
  const stride = v.byteStride ?? comps * size;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(g.bin.buffer, g.bin.byteOffset, g.bin.byteLength);
  const out: number[] = new Array(a.count * comps);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < comps; c++) {
    const o = base + i * stride + c * size;
    let x: number;
    switch (a.componentType) {
      case 5126: x = dv.getFloat32(o, true); break;
      case 5125: x = dv.getUint32(o, true); break;
      case 5123: x = dv.getUint16(o, true); if (a.normalized) x /= 65535; break;
      case 5121: x = dv.getUint8(o); if (a.normalized) x /= 255; break;
      case 5122: x = dv.getInt16(o, true); if (a.normalized) x = Math.max(x / 32767, -1); break;
      default: x = dv.getInt8(o); if (a.normalized) x = Math.max(x / 127, -1);
    }
    out[i * comps + c] = x;
  }
  return { data: out, n: a.count, comps };
}

// ---- petite algèbre
export function mat4(): Mat4 { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
export function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
export function fromTRS(t: Vec3, q: Quat, s: Vec3): Mat4 {
  const [x, y, z, w] = q;
  const m = new Float64Array(16);
  m[0] = (1 - 2 * (y * y + z * z)) * s[0]; m[1] = 2 * (x * y + z * w) * s[0]; m[2] = 2 * (x * z - y * w) * s[0];
  m[4] = 2 * (x * y - z * w) * s[1]; m[5] = (1 - 2 * (x * x + z * z)) * s[1]; m[6] = 2 * (y * z + x * w) * s[1];
  m[8] = 2 * (x * z + y * w) * s[2]; m[9] = 2 * (y * z - x * w) * s[2]; m[10] = (1 - 2 * (x * x + y * y)) * s[2];
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
}
export function apply(m: Mat4, p: Vec3): Vec3 {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}
function slerp(a: Quat, b: Quat, u: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) {
    const r = a.map((x, i) => x + (bb[i] - x) * u) as Quat;
    const l = Math.hypot(...r); return r.map(x => x / l) as Quat;
  }
  const th = Math.acos(d), s = Math.sin(th);
  const ka = Math.sin((1 - u) * th) / s, kb = Math.sin(u * th) / s;
  return a.map((x, i) => x * ka + bb[i] * kb) as Quat;
}

/** Squelette animable : TRS de chaque nœud, échantillonné à un instant d'une animation. */
export class Rig {
  readonly parent: number[];
  readonly names: string[];
  private animCache = new Map<string, { node: number; path: string; times: number[]; values: number[]; comps: number }[]>();
  constructor(readonly g: Gltf) {
    const nodes = g.json.nodes as any[];
    this.names = nodes.map(n => n.name ?? '');
    this.parent = nodes.map(() => -1);
    nodes.forEach((n, i) => (n.children ?? []).forEach((c: number) => { this.parent[c] = i; }));
  }
  node(name: string): number { const i = this.names.indexOf(name); if (i < 0) throw new Error('nœud absent : ' + name); return i; }
  animationNames(): string[] { return (this.g.json.animations ?? []).map((a: any) => a.name); }
  duration(anim: string): number {
    return Math.max(...this.channels(anim).map(c => c.times[c.times.length - 1]));
  }
  private channels(anim: string) {
    let c = this.animCache.get(anim);
    if (!c) {
      const a = (this.g.json.animations as any[]).find(x => x.name === anim);
      if (!a) throw new Error('animation absente : ' + anim);
      c = a.channels.map((ch: any) => {
        const s = a.samplers[ch.sampler];
        if (s.interpolation && s.interpolation !== 'LINEAR') throw new Error('interpolation non gérée : ' + s.interpolation);
        const out = readAccessor(this.g, s.output);
        return { node: ch.target.node, path: ch.target.path, times: readAccessor(this.g, s.input).data, values: out.data, comps: out.comps };
      });
      this.animCache.set(anim, c!);
    }
    return c!;
  }
  /** Matrices monde (scène) de tous les nœuds à l'instant t de l'animation (null = pose de liaison). */
  worldAt(anim: string | null, t: number): Mat4[] {
    const nodes = this.g.json.nodes as any[];
    const T: Vec3[] = nodes.map(n => (n.translation ?? [0, 0, 0]) as Vec3);
    const R: Quat[] = nodes.map(n => (n.rotation ?? [0, 0, 0, 1]) as Quat);
    const S: Vec3[] = nodes.map(n => (n.scale ?? [1, 1, 1]) as Vec3);
    if (anim) for (const c of this.channels(anim)) {
      const ts = c.times;
      let i = 0; while (i < ts.length - 2 && ts[i + 1] <= t) i++;
      const u = ts.length < 2 ? 0 : Math.max(0, Math.min(1, (t - ts[i]) / (ts[i + 1] - ts[i] || 1)));
      const at = (k: number) => c.values.slice(k * c.comps, (k + 1) * c.comps);
      const j = Math.min(ts.length - 1, i + 1);
      if (c.path === 'rotation') R[c.node] = slerp(at(i) as Quat, at(j) as Quat, u);
      else if (c.path === 'translation') T[c.node] = at(i).map((x, k) => x + (at(j)[k] - x) * u) as Vec3;
      else if (c.path === 'scale') S[c.node] = at(i).map((x, k) => x + (at(j)[k] - x) * u) as Vec3;
    }
    const W: Mat4[] = new Array(nodes.length);
    const get = (i: number): Mat4 => {
      if (W[i]) return W[i];
      const local = fromTRS(T[i], R[i], S[i]);
      return (W[i] = this.parent[i] < 0 ? local : mul(get(this.parent[i]), local));
    };
    nodes.forEach((_, i) => get(i));
    return W;
  }
  /** Boîte (y min/max et x/z) du personnage à une pose : sommets skinnés + maillages rigides, sauf `skipMeshNodes`. */
  bounds(W: Mat4[], skipMeshNodes: RegExp): { min: Vec3; max: Vec3 } {
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    const push = (p: Vec3) => { for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); } };
    const nodes = this.g.json.nodes as any[];
    nodes.forEach((n, ni) => {
      if (n.mesh === undefined || skipMeshNodes.test(n.name ?? '')) return;
      const mesh = this.g.json.meshes[n.mesh];
      const skin = n.skin !== undefined ? this.g.json.skins[n.skin] : null;
      const jointMats = skin ? (() => {
        const ibm = readAccessor(this.g, skin.inverseBindMatrices).data;
        return (skin.joints as number[]).map((j, k) => mul(W[j], Float64Array.from(ibm.slice(k * 16, k * 16 + 16))));
      })() : null;
      for (const p of mesh.primitives) {
        const pos = readAccessor(this.g, p.attributes.POSITION).data;
        if (!jointMats) { for (let i = 0; i < pos.length; i += 3) push(apply(W[ni], [pos[i], pos[i + 1], pos[i + 2]])); continue; }
        const J = readAccessor(this.g, p.attributes.JOINTS_0).data, Wt = readAccessor(this.g, p.attributes.WEIGHTS_0).data;
        for (let i = 0; i < pos.length / 3; i++) {
          const v: Vec3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
          const o: Vec3 = [0, 0, 0];
          for (let k = 0; k < 4; k++) {
            const w = Wt[i * 4 + k]; if (!w) continue;
            const q = apply(jointMats[J[i * 4 + k]], v);
            o[0] += w * q[0]; o[1] += w * q[1]; o[2] += w * q[2];
          }
          push(o);
        }
      }
    });
    return { min, max };
  }
}

/** Position monde (scène) d'un nœud. */
export const posOf = (W: Mat4[], i: number): Vec3 => [W[i][12], W[i][13], W[i][14]];
