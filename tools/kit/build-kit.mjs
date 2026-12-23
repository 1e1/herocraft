#!/usr/bin/env node
// H4 — build du kit d'habillage. Rejouable et déterministe (deux exécutions → mêmes octets).
//
// Usage (depuis la racine du dépôt) :
//   node tools/kit/build-kit.mjs <cache des packs>      ex. tools/spikes/h0/.cache
//
// Entrée : packs KayKit CC0 déjà téléchargés (tools/spikes/h0/fetch-assets.sh, puis
// tools/kit/fetch-packs.sh pour Medieval Hexagon), lus comme données
// non fiables (seuls des nombres sont extraits ; rien n'est exécuté).
// Sorties :
//   public/kit/kit.bin                 géométrie de tous les maillages sources (float32 / uint16)
//   public/kit/kit.json                index du binaire + infos de rendu par pièce (maillage, échelle verticale,
//                                      débord, hauteur totale visible `totalHeight` — mât compris pour les pièces `mast`)
//   public/kit/atlas.png               atlas fusionné 2048 × 2048 (Dungeon en haut à gauche, Halloween en haut
//                                      à droite, Medieval Hexagon en bas à gauche, bas-droit vide)
//   src/core/dressing/kit-manifest.json  PieceDef[] lisibles par le cœur
//
// Repère de sortie : celui de Babylon après le chargeur glTF (x' = −x, main gauche), pivot au centre
// de l'empreinte en plan, base à y = 0. Ordre des indices : cross(b − a, c − a) opposé à la normale,
// comme `CreateBox` (mesure H0) ; aucune réinversion n'est donc à faire au runtime.
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGltf } from './lib/gltf.mjs';
import { decodePng, encodePng } from './lib/png.mjs';
import { ATLAS, GENERATORS } from './lib/procgen.mjs';
import { PIECES, LOW_CAP } from './pieces.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const cacheArg = process.argv[2];
if (!cacheArg) {
  console.error('usage : node tools/kit/build-kit.mjs <cache des packs>');
  process.exit(2);
}
const cache = resolve(cacheArg);
const PACK_DIR = {
  dgn: join(cache, 'dungeon/addons/kaykit_dungeon_remastered/Assets/gltf'),
  hlw: join(cache, 'halloween/addons/kaykit_halloween_bits/Assets/gltf'),
  hex: join(cache, 'hexagon/addons/kaykit_medieval_hexagon_pack/Assets/gltf'),
};
const PACK_TEX = {
  dgn: join(cache, 'dungeon/addons/kaykit_dungeon_remastered/Assets/texture/dungeon_texture.png'),
  hlw: join(cache, 'halloween/addons/kaykit_halloween_bits/Assets/textures/halloweenbits_texture.png'),
  hex: join(cache, 'hexagon/addons/kaykit_medieval_hexagon_pack/Textures/hexagons_medieval.png'),
};
/** Recalage des UV dans l'atlas 2048² : u' = u·0,5 + ATLAS[pack].u, v' = v·0,5 + ATLAS[pack].v (procgen.mjs). */
const PACKS = ['dgn', 'hlw', 'hex'];

const OUT = join(repo, 'public/kit');
const MANIFEST = join(repo, 'src/core/dressing/kit-manifest.json');
const r6 = v => Math.round(v * 1e6) / 1e6;
const errors = [];
const fail = (id, msg) => errors.push(`${id} : ${msg}`);

// ------------------------------------------------------------------ atlas
function buildAtlas() {
  const W = ATLAS.size, H = ATLAS.size, data = Buffer.alloc(W * H * 4);
  for (const pack of PACKS) {
    const t = decodePng(readFileSync(PACK_TEX[pack]));
    if (t.width !== 1024 || t.height !== 1024) throw new Error(`texture ${pack} attendue en 1024²`);
    const ox = ATLAS[pack].u * W, oy = ATLAS[pack].v * H;
    for (let y = 0; y < 1024; y++) t.data.copy(data, ((oy + y) * W + ox) * 4, y * 1024 * 4, (y + 1) * 1024 * 4);
  }
  return encodePng({ width: W, height: H, data });
}

// ------------------------------------------------------------------ géométrie
function loadSource(p) {
  if ('gen' in p.src) {
    const g = GENERATORS[p.src.gen];
    if (!g) throw new Error(`générateur inconnu ${p.src.gen}`);
    const b = g();
    // UV déjà dans l'espace de l'atlas (procgen.mjs) : pas de recalage
    return { pack: null, positions: b.positions.slice(), normals: b.normals.slice(), uvs: b.uvs.slice(), indices: b.indices.slice(), mirror: false };
  }
  const g = readGltf(join(PACK_DIR[p.src.pack], p.src.file));
  return { pack: p.src.pack, ...g, mirror: true };
}

function bbox(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  return { min: mn, max: mx };
}

/** Volume signé, convention Babylon (positif = faces vers l'extérieur) : −Σ a·(b×c)/6 autour du centre de la boîte. */
function signedVolume(pos, idx, c) {
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3].map(o => [pos[o] - c[0], pos[o + 1] - c[1], pos[o + 2] - c[2]]);
    v += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  }
  return -v / 6;
}

/** Part des triangles dont l'ordre des indices suit la convention Babylon par rapport aux normales stockées. */
function windingOk(pos, nor, idx) {
  let ok = 0, tot = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
    const e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(...g) < 1e-12) continue;
    const n = [nor[a] + nor[b] + nor[c], nor[a + 1] + nor[b + 1] + nor[c + 1], nor[a + 2] + nor[b + 2] + nor[c + 2]];
    tot++;
    if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) ok++;
  }
  return tot ? ok / tot : 0;
}

function bake(p) {
  const s = loadSource(p);
  const pos = s.positions, nor = s.normals, uv = s.uvs, idx = s.indices;
  const k = p.scale;
  // 1. miroir glTF → Babylon (x' = −x, comme le nœud __root__ du chargeur) et échelle du kit
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (s.mirror ? -pos[i] : pos[i]) * k; pos[i + 1] *= k; pos[i + 2] *= k;
    if (s.mirror) nor[i] = -nor[i];
  }
  // le miroir inverse le sens de parcours : la convention glTF (CCW = avant, main droite) devient
  // exactement la convention Babylon attendue ; on ne touche donc pas aux indices (vérifié plus bas).
  const b0 = bbox(pos);
  const fileSink = p.sinkFromFile ? Math.max(0, -b0.min[1]) : 0;
  // 2. pivot : centre de la boîte (ou origine du fichier), base à y = 0
  const cx = p.pivot === 'origin' ? 0 : (b0.min[0] + b0.max[0]) / 2;
  const cz = p.pivot === 'origin' ? 0 : (b0.min[2] + b0.max[2]) / 2;
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= cx; pos[i + 1] -= b0.min[1]; pos[i + 2] -= cz; }
  // 3. UV dans l'atlas fusionné
  if (s.pack) for (let i = 0; i < uv.length; i += 2) { uv[i] = uv[i] * 0.5 + ATLAS[s.pack].u; uv[i + 1] = uv[i + 1] * 0.5 + ATLAS[s.pack].v; }
  const bb = bbox(pos);

  // ---------------- contrôles K1
  const sink = r6(p.sink ?? fileSink);
  if (Math.abs(bb.min[1]) > 0.001) fail(p.id, `base à ${bb.min[1]} au lieu de 0`);
  if (p.pivot !== 'origin') {
    const ox = (bb.min[0] + bb.max[0]) / 2, oz = (bb.min[2] + bb.max[2]) / 2;
    if (Math.abs(ox) > 0.001 || Math.abs(oz) > 0.001) fail(p.id, `pas centrée en plan (${ox}, ${oz})`);
  }
  const vol = signedVolume(pos, idx, [0, (bb.min[1] + bb.max[1]) / 2, 0]);
  if (!(vol > 0)) fail(p.id, `volume signé ${vol} ≤ 0 (faces retournées)`);
  const wind = windingOk(pos, nor, idx);
  if (wind < 0.9) fail(p.id, `ordre des indices conforme pour ${(wind * 100).toFixed(1)} % des triangles seulement`);
  // chaque UV tombe dans le quart de sa texture (pièce de pack) ou d'une texture connue (pièce générée)
  const cells = (s.pack ? [s.pack] : PACKS).map(k => ATLAS[k]);
  for (let i = 0; i < uv.length; i += 2) {
    if (!cells.some(c => uv[i] >= c.u && uv[i] <= c.u + 0.5 && uv[i + 1] >= c.v && uv[i + 1] <= c.v + 0.5)) { fail(p.id, `UV (${uv[i]}, ${uv[i + 1]}) hors de sa case d'atlas`); break; }
  }
  const halfW = p.footprint.w / 2, halfH = p.footprint.h / 2;
  const over = Math.max(0, -bb.min[0] - halfW, bb.max[0] - halfW, -bb.min[2] - halfH, bb.max[2] - halfH);
  if (idx.length / 3 > 0 && Math.max(...idx) > 65535) fail(p.id, 'plus de 65 536 sommets');
  return { pos, nor, uv, idx, bb, sink, overhang: r6(over), vol, wind };
}

// ------------------------------------------------------------------ main
const atlas = buildAtlas();
const meshes = [];
const chunks = [];
let offset = 0;
const pushArr = (arr, Type) => {
  const t = Type.from(arr, v => (Type === Float32Array ? Math.fround(r6(v)) : v));
  const buf = Buffer.from(t.buffer, t.byteOffset, t.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  const at = offset;
  chunks.push(buf, Buffer.alloc(pad));
  offset += buf.length + pad;
  return at;
};
const manifestPieces = [];
/** Source de lumière d'une pièce (`LIGHTS` de pieces.mjs) : couleur en composantes 0…1, rayon (tuiles), intensité. */
const lightOf = l => {
  const hex = l.color.replace('#', '');
  const c = i => r6(parseInt(hex.slice(i, i + 2), 16) / 255);
  if (!(l.radius > 0) || !(l.intensity > 0 && l.intensity <= 1)) fail('light', `réglage invalide ${JSON.stringify(l)}`);
  return { r: c(0), g: c(2), b: c(4), radius: l.radius, intensity: l.intensity };
};
const renderPieces = {};
const report = [];

for (const p of PIECES) {
  const g = bake(p);
  const meshId = p.id;
  const n = g.pos.length / 3;
  meshes.push({
    id: meshId,
    vertexCount: n,
    indexCount: g.idx.length,
    positions: pushArr(g.pos, Float32Array),
    normals: pushArr(g.nor, Float32Array),
    uvs: pushArr(g.uv, Float32Array),
    indices: pushArr(g.idx, Uint16Array),
    min: g.bb.min.map(r6),
    max: g.bb.max.map(r6),
  });
  const tris = g.idx.length / 3;
  const H = g.bb.max[1] - g.bb.min[1];
  const variants = [];
  if (p.linear) {
    // défaut = basse (≤ 1,2) ; `.tall` = pleine hauteur
    const tallY = p.tallScaleY ?? 1;
    const lowY = Math.min(1, LOW_CAP / H, tallY);
    variants.push({ id: p.id, scaleY: lowY, tags: [] });
    variants.push({ id: `${p.id}.tall`, scaleY: tallY, tags: ['tall'] });
  } else {
    variants.push({ id: p.id, scaleY: 1, tags: [] });
  }
  if (p.occludingHeight !== undefined) {
    // V1 — pièce à mât : PieceDef.height = hauteur occultante (corps plein), la totale va dans kit.json
    if (p.linear) fail(p.id, 'une pièce à mât n’a pas de variante `.tall`');
    if (!p.tags.includes('mast')) fail(p.id, 'hauteur occultante déclarée sans étiquette `mast`');
    if (p.occludingHeight > LOW_CAP + 1e-9) fail(p.id, `hauteur occultante ${p.occludingHeight} > ${LOW_CAP}`);
    if (p.occludingHeight > H - g.sink) fail(p.id, `hauteur occultante ${p.occludingHeight} > hauteur totale ${H - g.sink}`);
  } else if (p.tags.includes('mast')) fail(p.id, 'étiquette `mast` sans hauteur occultante');
  for (const v of variants) {
    const totalHeight = r6(H * v.scaleY - g.sink);
    const height = p.occludingHeight ?? totalHeight;
    manifestPieces.push({
      id: v.id,
      footprint: { ...p.footprint },
      pathMask: p.pathMask.slice(),
      noBuildHalo: p.noBuildHalo,
      height,
      sink: g.sink,
      sockets: { ...p.sockets },
      support: p.support.slice(),
      maxRelief: p.maxRelief,
      tris,
      tags: [...p.tags, ...v.tags, ...(p.light ? ['light'] : []), 'gen' in p.src ? 'generated' : `pack:${p.src.pack}`],
      ...(p.light ? { light: lightOf(p.light) } : {}),
    });
    renderPieces[v.id] = { mesh: meshId, scaleY: r6(v.scaleY), overhang: g.overhang, totalHeight };
    report.push({ id: v.id, footprint: `${p.footprint.w}×${p.footprint.h}`, height, totalHeight, sink: g.sink, tris, overhang: g.overhang, src: 'gen' in p.src ? 'généré' : `${p.src.pack}/${p.src.file}`, volume: r6(g.vol), winding: r6(g.wind) });
  }
}

if (errors.length) {
  console.error('ÉCHEC des contrôles :\n  ' + errors.join('\n  '));
  process.exit(1);
}

const bin = Buffer.concat(chunks);
const kitJson = { format: 'herocraft-kit/1', atlas: 'atlas.png', bin: 'kit.bin', byteLength: bin.length, meshes, pieces: renderPieces };
const conventions = {
  height: 'PieceDef.height = hauteur occultante (corps plein, celle que lit la règle d’ombre VIS-1). Pièces `mast` (poteaux de porte) : un élément fin (mât, bannière, potence) dépasse au-dessus ; leur hauteur totale est dans public/kit/kit.json (pieces[id].totalHeight), pas ici.',
  enclosures: 'Chaque famille (wall, palisade, fence) : module de 2 et de 1 (étiquette wall, sockets e/w), angle (corner, sockets n/e), poteau (post) en variantes basse et .tall ; poteau de porte (post + gate-post + mast) en une seule variante. Les poteaux ordinaires ne portent pas gate-post ; une ruine encadre ses ouvertures de piliers ordinaires (architecture v1.2).',
  scale: 'Props et petits objets des packs à ×0,65 des fichiers sources (pierre tombale ×0,46, gravats ×0,5) ; pièces linéaires ×0,5, variante basse plafonnée à 1,2.',
};
const manifest = { format: 'herocraft-kit-manifest/1', conventions, sourceMeshes: meshes.length, meshOf: Object.fromEntries(Object.entries(renderPieces).map(([k, v]) => [k, v.mesh])), pieces: manifestPieces };

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'kit.bin'), bin);
writeFileSync(join(OUT, 'kit.json'), JSON.stringify(kitJson, null, 1) + '\n');
writeFileSync(join(OUT, 'atlas.png'), atlas);
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');

const size = f => statSync(join(OUT, f)).size;
const total = ['kit.bin', 'kit.json', 'atlas.png'].reduce((s, f) => s + size(f), 0);
console.table(report);
console.log(`maillages sources : ${meshes.length} ; pièces : ${manifestPieces.length}`);
console.log(`public/kit : kit.bin ${size('kit.bin')} o, kit.json ${size('kit.json')} o, atlas.png ${size('atlas.png')} o — total ${total} o (${(total / 1048576).toFixed(2)} Mo)`);
console.log(`manifeste : ${MANIFEST}`);
