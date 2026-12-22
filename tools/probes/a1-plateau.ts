/**
 * Sonde du jalon A1, module « plateau » (`src/core/board/`) : pure, Node, sans dépendance.
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/a1-plateau.ts images [graine…]   (défaut : s0 s1)
 *       un PNG en niveaux de gris par canal de chaque carte, agrandi ×3, plus une image de contexte en couleur,
 *       dans tools/probes/reports/a1-plateau/<graine>/
 *   npx vite-node tools/probes/a1-plateau.ts det [n]            (défaut : 200)
 *       DET-1 sur s0…s(n-1) : deux générations, deux calculs, mêmes octets ; NAV-1 et DET-2 sur les mêmes cartes
 *   npx vite-node tools/probes/a1-plateau.ts mesure [n]         (défaut : 30)
 *       temps du calcul complet et d'un recalcul partiel, temps de génération dans la même passe, poids des cartes
 * Sorties JSON : tools/probes/reports/a1-plateau/<mode>.json ; le rapport (rapport.md) les cite.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { BoardMaps, computeBoardMaps, placementRect, updateBoardMaps } from '../../src/core/board';
import { requireKitPiece } from '../../src/core/dressing/kit';
import { simulationStream } from '../../src/core/math/streams';
import type { GeneratedMap } from '../../src/core/types';

const OUT = resolve('tools/probes/reports/a1-plateau');
const [, , mode = 'images', ...args] = process.argv;

// ---------------------------------------------------------------------------------------------------------
// PNG minimal (niveaux de gris 8 bits ou RVB 8 bits), sans dépendance

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** `channels` : 1 (gris) ou 3 (RVB). */
export function encodePng(width: number, height: number, pixels: Uint8Array, channels: 1 | 3): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 1 ? 0 : 2;
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}

/** Canal c d'une carte RGBA, agrandi ×s (plus proche voisin), multiplié par `gain`. */
function channelImage(data: Uint8Array, w: number, h: number, c: number, s: number, gain = 1): Uint8Array {
  const out = new Uint8Array(w * s * h * s);
  for (let y = 0; y < h * s; y++) {
    for (let x = 0; x < w * s; x++) out[y * w * s + x] = Math.min(255, data[4 * (Math.floor(y / s) * w + Math.floor(x / s)) + c] * gain);
  }
  return out;
}

/** Contexte en couleur, 12 px par tuile : relief en gris, eau en bleu, lave en orange, squelette en jaune, poses en rouge. */
function contextImage(m: GeneratedMap, s = 12): Uint8Array {
  const W = m.width * s;
  const out = new Uint8Array(W * m.height * s * 3);
  const posed = new Uint8Array(m.width * m.height);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.dressingOccupancy[y][x] & 1) posed[y * m.width + x] = 1;
  for (let py = 0; py < m.height * s; py++) {
    for (let px = 0; px < W; px++) {
      const x = Math.floor(px / s);
      const y = Math.floor(py / s);
      const t = m.tiles[y][x];
      const g = Math.round(40 + 200 * t.elevation);
      let rgb = [g, g, g];
      if (t.fluid === 'LAVA') rgb = [230, 90, 20];
      else if (t.isWater) rgb = t.isShallowWater ? [90, 160, 230] : [20, 60, 170];
      else if (posed[y * m.width + x]) rgb = [200, 40, 40];
      else if (t.prop) rgb = [g * 0.5, g * 0.8, g * 0.5].map(Math.round);
      if (m.reserved[y][x] & 1 && !t.isWater) rgb = [Math.round((rgb[0] + 255) / 2), Math.round((rgb[1] + 220) / 2), Math.round(rgb[2] / 2)];
      const o = 3 * (py * W + px);
      out[o] = rgb[0];
      out[o + 1] = rgb[1];
      out[o + 2] = rgb[2];
    }
  }
  return out;
}

function images(seeds: string[]): void {
  for (const seed of seeds) {
    const dir = join(OUT, seed);
    mkdirSync(dir, { recursive: true });
    const m = MapGenerator.generate({ seed });
    const b = computeBoardMaps(m);
    const S = 3;
    const write = (name: string, data: Uint8Array, w: number, h: number, c: number, s = S, gain = 1) =>
      writeFileSync(join(dir, `${name}.png`), encodePng(w * s, h * s, channelImage(data, w, h, c, s, gain), 1));
    // Indices de couche (0…7) multipliés par 32 pour être visibles.
    write('surface-R-coucheA-x32', b.surface, b.width, b.height, 0, S, 32);
    write('surface-G-coucheB-x32', b.surface, b.width, b.height, 1, S, 32);
    write('surface-B-poidsA', b.surface, b.width, b.height, 2);
    write('surface-A-variation', b.surface, b.width, b.height, 3);
    write('overlay-R-occlusion', b.overlay, b.width, b.height, 0);
    write('overlay-G-hauteur-ombre', b.overlay, b.width, b.height, 1);
    write('overlay-B-chemin-lisibilite', b.overlay, b.width, b.height, 2);
    write('overlay-A-rivage', b.overlay, b.width, b.height, 3);
    // Lecture humaine du rivage : écart à 128 multiplié par 8 (±16 texels, soit ±4 tuiles, couvrent la plage).
    const stretched = Uint8Array.from(b.overlay, (v, i) => (i % 4 === 3 ? Math.max(0, Math.min(255, 128 + 8 * (v - 128))) : v));
    write('overlay-A-rivage-contraste-x8', stretched, b.width, b.height, 3);
    for (const [c, n] of ['R-usure', 'G-humidite', 'B-couverture', 'A-brulure'].entries()) write(`groundState-${n}`, b.groundState, b.width, b.height, c);
    for (const [c, n] of ['R', 'G', 'B', 'A-libre'].entries()) write(`boardLight-${n}`, b.boardLight, b.lightWidth, b.lightHeight, c, S * 2);
    writeFileSync(join(dir, 'contexte.png'), encodePng(m.width * 12, m.height * 12, contextImage(m), 3));
    const lava = m.tiles.flat().filter(t => t.fluid === 'LAVA').length;
    console.log(`${seed} : ${m.width}×${m.height}, cataclysme ${m.cataclysm.type}, ${m.placements.length} poses, ${lava} tuiles de lave, eau ${m.tiles.flat().filter(t => t.isWater).length} tuiles → tools/probes/reports/a1-plateau/${seed}`);
  }
}

// ---------------------------------------------------------------------------------------------------------
// DET-1, NAV-1, DET-2

function fnv(bytes: Uint8Array, h = 0x811c9dc5): number {
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  return h >>> 0;
}
const boardHash = (b: BoardMaps) => [b.surface, b.overlay, b.groundState, b.boardLight].map(a => fnv(a).toString(16)).join('-');
function mapChecksum(m: GeneratedMap): string {
  const text = JSON.stringify(m, (k, v) => (k === 'generationDurationMs' || k === 'durationMs' ? 0 : v));
  return fnv(new TextEncoder().encode(text)).toString(16);
}
const navPrint = (m: GeneratedMap) => JSON.stringify([m.tiles.map(r => r.map(t => [t.walkable, t.clearance])), m.placements]);

function det(n: number): void {
  const failures: string[] = [];
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const seed = `s${i}`;
    const a = MapGenerator.generate({ seed });
    const b = MapGenerator.generate({ seed });
    const navBefore = navPrint(a);
    const sumBefore = mapChecksum(a);
    const sim = simulationStream(seed);
    const ha = boardHash(computeBoardMaps(a));
    const hb = boardHash(computeBoardMaps(b));
    const draws = [sim.next(), sim.next()].join();
    if (ha !== hb) failures.push(`${seed} DET-1 ${ha} ≠ ${hb}`);
    if (navPrint(a) !== navBefore) failures.push(`${seed} NAV-1`);
    if (mapChecksum(a) !== sumBefore) failures.push(`${seed} DET-2 (carte)`);
    const fresh = simulationStream(seed);
    if (draws !== [fresh.next(), fresh.next()].join()) failures.push(`${seed} DET-2 (flux)`);
  }
  const res = { seeds: n, failures, seconds: (performance.now() - t0) / 1000 };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'det.json'), JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 2));
  if (failures.length) process.exit(1);
}

// ---------------------------------------------------------------------------------------------------------
// Mesures

const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function mesure(n: number): void {
  for (let i = 0; i < 3; i++) computeBoardMaps(MapGenerator.generate({ seed: `chauffe${i}` }));
  const gen: number[] = [];
  const genWall: number[] = [];
  const full: number[] = [];
  const partial: number[] = [];
  const dirtyTexels: number[] = [];
  let clamped = 0;
  let sizes: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const seed = `s${i}`;
    const tg = performance.now();
    const m = MapGenerator.generate({ seed });
    genWall.push(performance.now() - tg);
    gen.push(m.generationDurationMs);
    const tf = performance.now();
    const b = computeBoardMaps(m);
    full.push(performance.now() - tf);
    sizes = { surface: b.surface.byteLength, overlay: b.overlay.byteLength, groundState: b.groundState.byteLength, boardLight: b.boardLight.byteLength };
    for (let k = 0; k < b.width * b.height; k++) if (b.overlay[4 * k + 1] === 255) clamped++;
    // Recalcul partiel : retrait de la pose la plus haute.
    let best = -1;
    for (let k = 0; k < m.placements.length; k++) {
      if (best < 0 || requireKitPiece(m.placements[k].pieceId).height > requireKitPiece(m.placements[best].pieceId).height) best = k;
    }
    if (best >= 0) {
      const removed = m.placements[best];
      const m2 = { ...m, placements: m.placements.filter((_, k) => k !== best) };
      const tp = performance.now();
      const r = updateBoardMaps(b, m2, placementRect(removed));
      partial.push(performance.now() - tp);
      dirtyTexels.push((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1));
    }
  }
  const res = {
    seeds: n,
    board: '72×40',
    generationMs: { mean: mean(gen), p95: q(gen, 0.95) },
    generationWallMs: { mean: mean(genWall), p95: q(genWall, 0.95) },
    boardFullMs: { mean: mean(full), p95: q(full, 0.95), max: Math.max(...full) },
    boardPartialMs: { mean: mean(partial), p95: q(partial, 0.95), max: Math.max(...partial) },
    dirtyTexels: { mean: mean(dirtyTexels), max: Math.max(...dirtyTexels) },
    shadowClampedTexels: clamped,
    bytes: { ...sizes, total: Object.values(sizes).reduce((a, b) => a + b, 0) }
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'mesure.json'), JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 2));
}

if (mode === 'images') images(args.length ? args : ['s0', 's1']);
else if (mode === 'det') det(Number(args[0] ?? 200));
else if (mode === 'mesure') mesure(Number(args[0] ?? 30));
else {
  console.error(`mode inconnu : ${mode}`);
  process.exit(2);
}
