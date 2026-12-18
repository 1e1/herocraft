// Lecture minimale de glTF 2.0 (.gltf + .bin externes, ou .glb) sans dépendance.
// Données non fiables : on ne lit que des nombres ; aucune URI n'est suivie hors du dossier du fichier,
// aucune URI `data:` ni absolue n'est acceptée.
import { readFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';

const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function safeSibling(file, uri) {
  if (/^[a-z]+:/i.test(uri) || uri.startsWith('/') || uri.includes('\\')) throw new Error(`URI refusée : ${uri}`);
  const dir = dirname(file);
  const p = normalize(join(dir, decodeURIComponent(uri)));
  if (!p.startsWith(dir + sep)) throw new Error(`URI hors du dossier : ${uri}`);
  return p;
}

function parse(file) {
  const raw = readFileSync(file);
  if (raw.readUInt32LE(0) === 0x46546c67) {
    // GLB : en-tête 12 octets, chunk JSON puis chunk BIN
    const jsonLen = raw.readUInt32LE(12);
    const json = JSON.parse(raw.subarray(20, 20 + jsonLen).toString('utf8'));
    const binStart = 20 + jsonLen;
    const bin = raw.length > binStart + 8 ? raw.subarray(binStart + 8, binStart + 8 + raw.readUInt32LE(binStart)) : null;
    return { json, buffers: [bin] };
  }
  const json = JSON.parse(raw.toString('utf8'));
  return { json, buffers: (json.buffers ?? []).map(b => readFileSync(safeSibling(file, b.uri))) };
}

function readAccessor(json, buffers, i) {
  const a = json.accessors[i];
  const [Arr, size] = COMP[a.componentType];
  const n = NCOMP[a.type];
  const out = new Float64Array(a.count * n);
  if (a.bufferView === undefined) return out;
  const bv = json.bufferViews[a.bufferView];
  const buf = buffers[bv.buffer ?? 0];
  const stride = bv.byteStride || size * n;
  const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const get = { 5120: o => dv.getInt8(o), 5121: o => dv.getUint8(o), 5122: o => dv.getInt16(o, true), 5123: o => dv.getUint16(o, true), 5125: o => dv.getUint32(o, true), 5126: o => dv.getFloat32(o, true) }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = get(base + k * stride + c * size);
  void Arr;
  return out;
}

// --- matrices 4×4 colonne par colonne (convention glTF)
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function trs(node) {
  if (node.matrix) return node.matrix.slice();
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
  for (let i = 0; i < 3; i++) { r[i] *= sx; r[4 + i] *= sy; r[8 + i] *= sz; }
  r[12] = tx; r[13] = ty; r[14] = tz;
  return r;
}

/**
 * Toutes les primitives triangulées de la scène par défaut, transformation des nœuds cuite,
 * dans l'espace glTF (main droite, Y vers le haut). Normales renormalisées.
 * @returns {{ positions: number[], normals: number[], uvs: number[], indices: number[], nodes: string[] }}
 */
export function readGltf(file, { skipNode } = {}) {
  const { json, buffers } = parse(file);
  const positions = [], normals = [], uvs = [], indices = [], nodes = [];
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene ? scene.nodes : json.nodes.map((_, i) => i).filter(i => !json.nodes.some(n => n.children?.includes(i)));
  const visit = (ni, parent) => {
    const node = json.nodes[ni];
    const m = mul(parent, trs(node));
    if (skipNode?.(node.name ?? '')) return;
    if (node.mesh !== undefined) {
      nodes.push(node.name ?? `#${ni}`);
      // matrice normale : inverse transposée du bloc 3×3 (échelles non uniformes)
      // A[r][c] = m[c*4 + r] ; n' = (A⁻¹)ᵀ n = cof(A) n / det, cof = matrice des cofacteurs
      const A = (r, c) => m[c * 4 + r];
      const cof = (r, c) => {
        const r0 = (r + 1) % 3, r1 = (r + 2) % 3, c0 = (c + 1) % 3, c1 = (c + 2) % 3;
        return A(r0, c0) * A(r1, c1) - A(r0, c1) * A(r1, c0);
      };
      const det = A(0, 0) * cof(0, 0) + A(0, 1) * cof(0, 1) + A(0, 2) * cof(0, 2);
      // inv rangé ligne par ligne : n'_i = Σ_j cof(i, j) n_j / det
      const inv = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => cof(i, j) / det));
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) continue;
        const P = readAccessor(json, buffers, prim.attributes.POSITION);
        const N = prim.attributes.NORMAL !== undefined ? readAccessor(json, buffers, prim.attributes.NORMAL) : null;
        const T = prim.attributes.TEXCOORD_0 !== undefined ? readAccessor(json, buffers, prim.attributes.TEXCOORD_0) : null;
        const count = P.length / 3;
        const I = prim.indices !== undefined ? readAccessor(json, buffers, prim.indices) : Float64Array.from({ length: count }, (_, i) => i);
        const base = positions.length / 3;
        for (let k = 0; k < count; k++) {
          const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
          positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
          let nx = 0, ny = 1, nz = 0;
          if (N) {
            const u = N[k * 3], v = N[k * 3 + 1], w = N[k * 3 + 2];
            // (inverse)ᵀ : ligne i de inv = colonne i de inv transposée
            nx = inv[0] * u + inv[1] * v + inv[2] * w;
            ny = inv[3] * u + inv[4] * v + inv[5] * w;
            nz = inv[6] * u + inv[7] * v + inv[8] * w;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
          }
          normals.push(nx, ny, nz);
          uvs.push(T ? T[k * 2] : 0, T ? T[k * 2 + 1] : 0);
        }
        // déterminant négatif : l'ordre des sommets s'inverse pour garder la face avant
        for (let t = 0; t < I.length; t += 3) {
          if (det < 0) indices.push(base + I[t], base + I[t + 2], base + I[t + 1]);
          else indices.push(base + I[t], base + I[t + 1], base + I[t + 2]);
        }
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const r of roots) visit(r, ident());
  return { positions, normals, uvs, indices, nodes };
}
