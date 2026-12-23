/**
 * PNG minimal, sans dépendance (node:zlib) : lecture des captures de Chromium (8 bits, RGB ou RGBA, non
 * entrelacées) et écriture RGBA (filtre 0). Sert aux sondes a1-shaders : comparaison d'images, échantillons.
 */
import { deflateSync, inflateSync } from 'node:zlib';

export interface Image { width: number; height: number; data: Uint8Array /* RGBA */ }

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

export function decodePng(buf: Uint8Array): Image {
  for (let i = 0; i < 8; i++) if (buf[i] !== SIG[i]) throw new Error('pas un PNG');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0;
  const idat: Uint8Array[] = [];
  while (p < buf.length) {
    const len = dv.getUint32(p); const type = String.fromCharCode(...buf.subarray(p + 4, p + 8));
    const body = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); depth = body[8]; color = body[9]; interlace = body[12]; }
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) throw new Error(`PNG non géré (profondeur ${depth}, couleur ${color}, entrelacement ${interlace})`);
  const bpp = color === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat.map(b => Buffer.from(b))));
  const stride = width * bpp;
  const out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      out[o] = cur[x * bpp]; out[o + 1] = cur[x * bpp + 1]; out[o + 2] = cur[x * bpp + 2]; out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    [prev, cur] = [cur, prev];
  }
  return { width, height, data: out };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length); const dv = new DataView(out.buffer);
  dv.setUint32(0, body.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8); dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length))); return out;
}

export function encodePng(img: Image): Uint8Array {
  const { width, height, data } = img;
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array(SIG), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, q) => s + q.length, 0)); let o = 0; for (const q of parts) { out.set(q, o); o += q.length; } return out;
}

/** Pixel (r, g, b) en (x, y), coordonnées entières bornées à l'image. */
export function pixel(img: Image, x: number, y: number): [number, number, number] {
  const xi = Math.min(img.width - 1, Math.max(0, Math.round(x))), yi = Math.min(img.height - 1, Math.max(0, Math.round(y)));
  const o = (yi * img.width + xi) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]];
}

/** Comparaison de deux images de même taille : pixels différents, écart maximal par canal, et image des écarts. */
export function diffImages(a: Image, b: Image, threshold = 0): { differing: number; maxDelta: number; total: number; bbox: [number, number, number, number] | null; diff: Image } {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`tailles différentes : ${a.width}×${a.height} et ${b.width}×${b.height}`);
  const diff = new Uint8Array(a.data.length); let differing = 0, maxDelta = 0; let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let i = 0, n = 0; i < a.data.length; i += 4, n++) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    if (d > maxDelta) maxDelta = d;
    const g = a.data[i] * 0.3 + a.data[i + 1] * 0.59 + a.data[i + 2] * 0.11;
    if (d > threshold) { differing++; diff[i] = 255; diff[i + 1] = 0; diff[i + 2] = 255; const x = n % a.width, y = (n / a.width) | 0; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    else { diff[i] = diff[i + 1] = diff[i + 2] = g * 0.35; }
    diff[i + 3] = 255;
  }
  return { differing, maxDelta, total: a.width * a.height, bbox: x1 >= 0 ? [x0, y0, x1, y1] : null, diff: { width: a.width, height: a.height, data: diff } };
}

/** Réduction par `k` (moyenne de chaque bloc k×k, arrondie) : références REG-1 allégées. */
export function downscale(img: Image, k: number): Image {
  const w = Math.floor(img.width / k), h = Math.floor(img.height / k), out = new Uint8Array(w * h * 4), n = k * k;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    let acc = 0;
    for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) acc += img.data[((k * y + yy) * img.width + k * x + xx) * 4 + c];
    out[(y * w + x) * 4 + c] = Math.round(acc / n);
  }
  return { width: w, height: h, data: out };
}

/** PNG RGB (alpha jeté), filtre de Paeth sur chaque ligne : 3 à 4 fois plus léger que `encodePng` sur une capture. */
export function encodePngCompact(img: Image): Uint8Array {
  const { width, height, data } = img;
  const stride = width * 3;
  const raw = new Uint8Array(height * (stride + 1));
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) cur[x * 3 + c] = data[(y * width + x) * 4 + c];
    const o = y * (stride + 1);
    raw[o] = 4;
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? cur[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0;
      const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
      raw[o + 1 + i] = (cur[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
    [prev, cur] = [cur, prev];
  }
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 2;
  const parts = [new Uint8Array(SIG), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, q) => s + q.length, 0)); let o = 0; for (const q of parts) { out.set(q, o); o += q.length; } return out;
}
