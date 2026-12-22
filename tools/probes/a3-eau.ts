/**
 * Sondes du jalon A3 : surface de l'eau et de la lave ([SPEC-WAT-003], rapport :
 * tools/probes/reports/a3-eau/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/a3-eau.ts <commande> [--chrome <chemin>] [--seeds s24,s19]
 *   donnees    sans navigateur, 30 graines : méthode du rivage (champ B-spline interpolant contre `overlay.A`), part
 *              affichée de chaque tuile (eau, gué, profond, lave, sec voisin), écart du tracé lissé des rivières,
 *              lèvre et risque de scintillement, triangles, rapides → donnees/
 *   essai      (d) sol net et (f) sol net + eau en vue de jeu et vue entière, PNG dans $TMPDIR (mise au point)
 *   maquette   2 graines × 2 vues × (d), (f), cadrage identique, temps figé, côte à côte, plus gros plans (rive de lac,
 *              coude de rivière, embouchure, lave) → JPEG
 *   lis        contraste gué / eau profonde et eau / rive, COL-1 (sol sec et surface d'eau), sur captures, 6 graines
 *   budget     draw calls, textures par matériau, triangles, 6 graines
 * Jeu réel (`index.html`), relief par défaut (continu), `?seed=<graine>&fige=1`, 1920×1080, interface masquée.
 * A1S_PORT : port de Vite (défaut 5193).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, composeJpeg, openGame, setView, sleep, startChrome, startVite, waitReady, type Browser } from './a1-shaders-cdp';
import { pixel, type Image } from './png';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { computeBoardMaps } from '../../src/core/board';
import { DEFAULT_SURFACE_OPTIONS, HEIGHT_SCALE } from '../../src/core/terrain/surface';
import type { GeneratedMap } from '../../src/core/types';
import { FLUID_LOOK, bspline, buildFluidField, buildFluidMesh, displayedCoverage, displayedFluid, fluidKind, fluidSurfaceY, interpolatingCoefficients } from '../../src/renderer/board/water-surface';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports/a3-eau');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const cmd = process.argv[2];
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const quant = (a: number[], q: number) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };

type View = 'suivi' | 'reperage';
const VIEWS: [View, string][] = [['suivi', 'jeu'], ['reperage', 'entiere']];
const STATES = [
  { key: 'd-sol-net', mode: 'toon-sol', label: '(d) sol net, sans surface d\'eau' },
  { key: 'f-eau', mode: 'toon-eau', label: '(f) sol net + surface d\'eau et de lave' }
] as const;
const SEEDS_30 = Array.from({ length: 30 }, (_, i) => `s${i}`);

async function setShading(b: Browser, mode: string): Promise<number> {
  const t0 = Date.now();
  await b.evalJs(`__herocraft.setShading(${JSON.stringify(mode)})`);
  await waitReady(b);
  const ms = Date.now() - t0;
  await sleep(600);
  return ms;
}

// ---------------------------------------------------------------------------------------------------------
// Données (sans navigateur)

/** Champ « escalier » ou distance signée d'`overlay.A` (bilinéaire, éventuellement moyennée sur 4 points), en tuiles. */
function overlayShore(map: GeneratedMap, blur: number): (gx: number, gy: number) => number {
  const maps = computeBoardMaps(map, { surface: DEFAULT_SURFACE_OPTIONS });
  const W4 = maps.width, H4 = maps.height;
  const a = (sx: number, sy: number) => maps.overlay[4 * (Math.min(H4 - 1, Math.max(0, sy)) * W4 + Math.min(W4 - 1, Math.max(0, sx))) + 3];
  const bil = (gx: number, gy: number) => {
    const u = (gx + 0.5) * 4 - 0.5, v = (gy + 0.5) * 4 - 0.5;
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    return ((a(x0, y0) * (1 - fx) + a(x0 + 1, y0) * fx) * (1 - fy) + (a(x0, y0 + 1) * (1 - fx) + a(x0 + 1, y0 + 1) * fx) * fy - 127.5) / 4;
  };
  if (!blur) return bil;
  return (gx, gy) => (bil(gx - blur, gy - blur) + bil(gx + blur, gy - blur) + bil(gx - blur, gy + blur) + bil(gx + blur, gy + blur)) / 4;
}

/** B-spline sur des coefficients (doubles, sans codage 8 bits). */
function splineOf(c: Float64Array, W: number, H: number): (gx: number, gy: number) => number {
  return (gx, gy) => {
    let s = 0;
    for (let j = Math.floor(gy) - 1; j <= Math.floor(gy) + 2; j++) for (let i = Math.floor(gx) - 1; i <= Math.floor(gx) + 2; i++) {
      s += bspline(gx - i) * bspline(gy - j) * c[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
    }
    return s;
  };
}

interface MethodStats { wCov: number[]; wCenterMiss: number; dCov: number[]; dCenterHit: number; kappa: number[]; axis: number; pts: number }

/** Part couverte des tuiles d'eau et de leurs voisines sèches (hors lave), courbure et alignement du contour. */
function methodStats(map: GeneratedMap, f: (gx: number, gy: number) => number, th: number, acc: MethodStats, contour: boolean): void {
  const W = map.width, H = map.height, N = 8;
  const water = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && fluidKind(map.tiles[y][x]) === 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const isW = water(x, y);
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (water(x + dx, y + dy)) near = true;
    if (!near || (!isW && fluidKind(map.tiles[y][x]) === 2)) continue;
    let cov = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (f(x - 0.5 + (i + 0.5) / N, y - 0.5 + (j + 0.5) / N) > th) cov++;
    cov /= N * N;
    const center = f(x, y) > th;
    if (isW) { acc.wCov.push(cov); if (!center) acc.wCenterMiss++; } else { acc.dCov.push(cov); if (center) acc.dCenterHit++; }
  }
  if (!contour) return;
  const h = 1 / 8, e = 0.02;
  for (let gy = 0; gy < H - 1; gy += h) for (let gx = 0; gx < W - 1; gx += h) {
    const a = f(gx, gy) - th, b = f(gx + h, gy) - th;
    if ((a > 0) === (b > 0)) continue;
    const px = gx + (h * a) / (a - b), py = gy;
    const fx = (f(px + e, py) - f(px - e, py)) / (2 * e), fy = (f(px, py + e) - f(px, py - e)) / (2 * e);
    const fxx = (f(px + e, py) - 2 * f(px, py) + f(px - e, py)) / (e * e), fyy = (f(px, py + e) - 2 * f(px, py) + f(px, py - e)) / (e * e);
    const fxy = (f(px + e, py + e) - f(px + e, py - e) - f(px - e, py + e) + f(px - e, py - e)) / (4 * e * e);
    const g2 = fx * fx + fy * fy;
    if (g2 < 1e-9) continue;
    acc.kappa.push(Math.abs((fxx * fy * fy - 2 * fxy * fx * fy + fyy * fx * fx) / Math.pow(g2, 1.5)));
    acc.pts++;
    const ang = (Math.atan2(fy, fx) * 180) / Math.PI;
    if (Math.min(...[-180, -90, 0, 90, 180].map(a0 => Math.abs(ang - a0))) < 5) acc.axis++;
  }
}

function donnees(): void {
  const seeds = (arg('--seeds') ?? SEEDS_30.join(',')).split(',');
  const S = DEFAULT_SURFACE_OPTIONS;
  const methods: Record<string, MethodStats> = {};
  const M = (k: string) => (methods[k] ??= { wCov: [], wCenterMiss: 0, dCov: [], dCenterHit: 0, kappa: [], axis: 0, pts: 0 });
  const cov = { ford: [] as number[], deep: [] as number[], lava: [] as number[], river: [] as number[], riverDeep: [] as number[], dryWater: [] as number[], dryLava: [] as number[] };
  let dryCenterHit = 0, wetCenterMiss = 0, fordHalf = 0, deepUnder75 = 0, dryOver25 = 0;
  const tris: number[] = [], skirts: number[] = [], lips: number[] = [], perSeed: Record<string, unknown>[] = [];
  let visible = 0, zfight = 0;
  const climbs: number[] = [];
  const drops: number[] = [];
  const riverDev: number[] = [];
  for (const seed of seeds) {
    const map = MapGenerator.generate({ seed });
    const W = map.width, H = map.height;
    // méthodes du rivage (eau seule)
    const water = new Float64Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) water[y * W + x] = fluidKind(map.tiles[y][x]) === 1 ? 1 : 0;
    methodStats(map, (gx, gy) => water[Math.min(H - 1, Math.max(0, Math.round(gy))) * W + Math.min(W - 1, Math.max(0, Math.round(gx)))], 0.5, M('a. escalier (tuiles)'), false);
    methodStats(map, overlayShore(map, 0), 0, M('b. overlay.A, ligne 0'), true);
    methodStats(map, overlayShore(map, 0.35), 0, M('c. overlay.A moyennée sur 4 points à ±0,35 tuile'), true);
    methodStats(map, splineOf(water, W, H), 0.5, M('d. B-spline approchante du masque, seuil 0,5'), true);
    methodStats(map, splineOf(interpolatingCoefficients(water, W, H), W, H), 0.5, M('e. B-spline interpolante du masque, seuil 0,5 (retenue)'), true);
    // ce qui est affiché (champ codé 8 bits + test de profondeur contre le terrain)
    const field = buildFluidField(map), mesh = buildFluidMesh(map, S);
    tris.push(mesh.triangles); skirts.push(mesh.skirtTriangles);
    const c = displayedCoverage(map, field, mesh, S, 8);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = map.tiles[y][x], k = fluidKind(t), v = c[y * W + x];
      const d = displayedFluid(map, field, mesh, S, x, y).kind;
      if (k === 1) {
        (t.isShallowWater ? cov.ford : cov.deep).push(v);
        if (t.isRiver) (t.isShallowWater ? cov.river : cov.riverDeep).push(v);
        if (!d) wetCenterMiss++;
        if (t.isShallowWater && v < 0.5) fordHalf++;
        if (!t.isShallowWater && v < 0.75) deepUnder75++;
      } else if (k === 2) {
        cov.lava.push(v);
        if (!d) wetCenterMiss++;
      } else if (v > 0 || [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => { const n = map.tiles[y + dy]?.[x + dx]; return !!n && fluidKind(n) > 0; })) {
        const nearLava = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => { const n = map.tiles[y + dy]?.[x + dx]; return !!n && fluidKind(n) === 2; });
        (nearLava ? cov.dryLava : cov.dryWater).push(v);
        if (d) dryCenterHit++;
        if (v > 0.25) dryOver25++;
      }
    }
    // rivières : écart du tracé affiché (bord de l'eau) aux tuiles en eau, mesuré à la tuile près sur 8×8 points
    // = part affichée des tuiles de rivière et des tuiles sèches voisines d'une rivière
    for (const r of map.hydrology.rivers) {
      for (let i = 1; i < r.tiles.length; i++) {
        const a = map.tiles[r.tiles[i - 1].y][r.tiles[i - 1].x], b = map.tiles[r.tiles[i].y][r.tiles[i].x];
        if (a.isWater && b.isWater) drops.push((a.waterSurface - b.waterSurface) * HEIGHT_SCALE);
      }
      const seen = new Set<number>();
      for (const p of r.tiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const x = p.x + dx, y = p.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H || fluidKind(map.tiles[y][x]) || seen.has(y * W + x)) continue;
        seen.add(y * W + x);
        riverDev.push(c[y * W + x]);
      }
    }
    // lèvre (surface au-dessus du terrain là où le champ coupe) et marge contre le scintillement
    for (let gy = 0; gy < H - 1; gy += 0.125) for (let gx = 0; gx < W - 1; gx += 0.125) {
      const p = displayedFluid(map, field, mesh, S, gx, gy);
      if (!p.kind) continue;
      visible++;
      if (p.gap < 0.005) zfight++;
      if (p.kind === 1) {
        // montée de l'eau le long d'une berge : cote affichée − surface de l'étendue la plus haute autour du point
        let sRef = -Infinity;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const t = map.tiles[Math.round(gy) + dy]?.[Math.round(gx) + dx];
          if (t && fluidKind(t) === 1) sRef = Math.max(sRef, t.waterSurface * HEIGHT_SCALE);
        }
        if (sRef > -Infinity) climbs.push(fluidSurfaceY(mesh, W, H, gx, gy) - sRef);
      }
      for (const [dx, dy] of [[0.125, 0], [0, 0.125]]) {
        const q = displayedFluid(map, field, mesh, S, gx + dx, gy + dy);
        if (!q.kind && q.cover <= FLUID_LOOK.threshold) lips.push(p.gap);
      }
    }
    perSeed.push({ seed, triangles: mesh.triangles, skirt: mesh.skirtTriangles, water: cov.ford.length, rivers: map.hydrology.rivers.length });
  }
  const L: string[] = [];
  L.push(`# Données A3 (sans navigateur), ${seeds.length} graines (${seeds[0]}…${seeds[seeds.length - 1]}), relief continu`, '');
  L.push('## Méthode du rivage (eau seule ; 8×8 points par tuile)', '');
  L.push('| méthode | eau : part couverte min ; p01 ; médiane | centres d\'eau manqués | sec voisin : part couverte max ; p99 | centres secs touchés | courbure du rivage p50 ; p95 (1/tuile) | rivage à ±5° d\'un axe |', '|---|---|---:|---|---:|---|---:|');
  for (const [k, m] of Object.entries(methods)) {
    L.push(`| ${k} | ${r2(quant(m.wCov, 0))} ; ${r2(quant(m.wCov, 0.01))} ; ${r2(quant(m.wCov, 0.5))} | ${m.wCenterMiss} | ${r2(quant(m.dCov, 1))} ; ${r2(quant(m.dCov, 0.99))} | ${m.dCenterHit} | ${m.pts ? `${r2(quant(m.kappa, 0.5))} ; ${r2(quant(m.kappa, 0.95))}` : 'angles droits'} | ${m.pts ? `${Math.round((m.axis / m.pts) * 100)} %` : '100 %'} |`);
  }
  const row = (label: string, a: number[]) => `| ${label} | ${a.length} | ${r2(quant(a, 0))} | ${r2(quant(a, 0.01))} | ${r2(quant(a, 0.05))} | ${r2(quant(a, 0.5))} | ${r2(quant(a, 1))} |`;
  L.push('', '## Ce qui est affiché (champ codé sur 8 bits, test de profondeur contre le terrain)', '');
  L.push('| tuiles | n | min | p01 | p05 | médiane | max |', '|---|---:|---:|---:|---:|---:|---:|');
  L.push(row('gué (part affichée en eau)', cov.ford), row('eau profonde', cov.deep), row('… dont rivière, gué', cov.river), row('… dont rivière, profonde', cov.riverDeep), row('lave', cov.lava));
  L.push(row('sèche voisine d\'eau (part affichée en fluide)', cov.dryWater), row('sèche voisine de lave', cov.dryLava), row('sèche voisine d\'une rivière', riverDev));
  L.push('', `- Centres de tuiles fluides non affichés : **${wetCenterMiss}** ; centres de tuiles sèches affichés en fluide : **${dryCenterHit}**.`);
  L.push(`- Gués affichés à moins de 50 % : ${fordHalf} ; eau profonde affichée à moins de 75 % : ${deepUnder75} ; tuiles sèches affichées à plus de 25 % : ${dryOver25}.`);
  L.push(`- Lèvre (surface au-dessus du terrain là où le champ coupe l'eau), unités monde : médiane ${r3(quant(lips, 0.5))}, p95 ${r3(quant(lips, 0.95))}, max ${r3(quant(lips, 1))} (1 unité ≈ 46 px en vue de jeu).`);
  L.push(`- Montée de l'eau affichée au-dessus de la surface de son étendue (suivi des berges hautes, dernière demi-tuile), unités : médiane ${r3(quant(climbs, 0.5))}, p95 ${r3(quant(climbs, 0.95))}, p99 ${r3(quant(climbs, 0.99))}, max ${r3(quant(climbs, 1))} ; part des points d'eau affichés montés de plus de 0,1 : ${r2((climbs.filter(c => c > 0.1).length / Math.max(1, climbs.length)) * 100)} %.`);
  L.push(`- Points d'eau affichés à moins de 5 mm (0,005 unité) au-dessus du terrain (risque de scintillement) : ${r2((zfight / Math.max(1, visible)) * 100)} % (${zfight} / ${visible}).`);
  L.push(`- Triangles du maillage (eau + lave, jupes comprises) : min ${Math.min(...tris)}, médiane ${quant(tris, 0.5)}, max ${Math.max(...tris)} ; dont jupes du bord max ${Math.max(...skirts)}. Budget du plan : 1 500.`);
  L.push(`- Rivières : chute de surface d'une tuile à la suivante (unités) : médiane ${r3(quant(drops, 0.5))}, p90 ${r3(quant(drops, 0.9))}, p99 ${r3(quant(drops, 0.99))}, max ${r3(quant(drops, 1))} ; ${drops.filter(d => d > 0.1).length} pas > 0,1 et ${drops.filter(d => d > 0.2).length} > 0,2 sur ${drops.length}.`);
  write('donnees/donnees.md', L.join('\n') + '\n');
  write('donnees/donnees.json', JSON.stringify({ seeds, perSeed }, null, 1) + '\n');
  console.log(L.join('\n'));
}

// ---------------------------------------------------------------------------------------------------------
// Captures

interface FluidInfo { width: number; height: number; kinds: number[][]; rivers: { tiles: { x: number; y: number }[]; mouth: { kind: string; x: number; y: number } }[] }

function closeUps(seed: string): { name: string; x: number; y: number }[] {
  const map = MapGenerator.generate({ seed });
  const W = map.width, H = map.height;
  const k = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : fluidKind(map.tiles[y][x]));
  const out: { name: string; x: number; y: number }[] = [];
  // rive de lac : centre du plus grand lac décalé vers sa rive sud (face à la caméra)
  const big = [...map.hydrology.bodies].filter(b => b.kind === 'lake').sort((a, b) => b.tiles - a.tiles)[0];
  if (big) {
    let sx = 0, sy = 0, n = 0, maxY = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].waterBodyId === big.id) { sx += x; sy += y; n++; maxY = Math.max(maxY, y); }
    out.push({ name: 'rive-de-lac', x: Math.round(sx / n), y: Math.round((sy / n + maxY) / 2) });
  }
  // coude de rivière : tuile où le tracé tourne, la plus éloignée de l'embouchure ; embouchure : dernière tuile
  const river = [...map.hydrology.rivers].sort((a, b) => b.tiles.length - a.tiles.length)[0];
  if (river) {
    const t = river.tiles;
    let bend = t[Math.floor(t.length / 2)];
    for (let i = 1; i < t.length - 1; i++) {
      const d1 = [t[i].x - t[i - 1].x, t[i].y - t[i - 1].y], d2 = [t[i + 1].x - t[i].x, t[i + 1].y - t[i].y];
      if (d1[0] !== d2[0] || d1[1] !== d2[1]) { bend = t[i]; if (i > t.length / 3) break; }
    }
    out.push({ name: 'coude-de-riviere', ...bend });
    const mouthRiver = map.hydrology.rivers.find(r => r.mouth.kind === 'lake') ?? river;
    const last = mouthRiver.tiles[mouthRiver.tiles.length - 1];
    out.push({ name: 'embouchure', ...last });
  }
  // lave : barycentre des tuiles de lave
  let lx = 0, ly = 0, ln = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (k(x, y) === 2) { lx += x; ly += y; ln++; }
  if (ln) out.push({ name: 'lave', x: Math.round(lx / ln), y: Math.round(ly / ln) });
  return out;
}

async function essai(b: Browser, base: string) {
  const dir = mkdtempSync(join(tmpdir(), 'a3-eau-essai-'));
  for (const seed of (arg('--seeds') ?? 's24').split(',')) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    for (const st of STATES) {
      await setShading(b, st.mode);
      for (const [v, name] of VIEWS) { await setView(b, v); writeFileSync(join(dir, `${seed}-${name}-${st.key}.png`), (await b.shoot()).png); }
    }
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
    for (const c of closeUps(seed)) {
      await b.evalJs(`__herocraft.closeUp(${c.x}, ${c.y}, ${radius})`); await sleep(900);
      writeFileSync(join(dir, `${seed}-gros-plan-${c.name}.png`), (await b.shoot()).png);
    }
    await b.evalJs('__herocraft.closeUp(0, 0, null)');
    console.log(seed, JSON.stringify(await b.evalJs('__herocraft.shading().fluid')));
  }
  console.log(`essai : ${dir}`);
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
}

async function maquette(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's24,s19').split(',');
  const notes: Record<string, unknown> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const cu = closeUps(seed);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
    const shots: Record<string, Uint8Array> = {};
    for (const st of STATES) {
      await setShading(b, st.mode);
      for (const [v, name] of VIEWS) {
        await setView(b, v);
        shots[`${name}-${st.key}`] = (await b.shoot()).png;
        write(`${seed}-${name}-${st.key}.jpg`, await b.shootJpeg(80));
      }
      await setView(b, 'suivi');
      for (const c of cu) {
        await b.evalJs(`__herocraft.closeUp(${c.x}, ${c.y}, ${radius})`); await sleep(900);
        shots[`gros-plan-${c.name}-${st.key}`] = (await b.shoot()).png;
      }
      await b.evalJs('__herocraft.closeUp(0, 0, null)'); await sleep(600);
    }
    for (const [, name] of VIEWS) {
      write(`${seed}-${name}-cote-a-cote.jpg`, await composeJpeg(b, STATES.map(st => shots[`${name}-${st.key}`]), STATES.map(st => `${seed} · ${name === 'jeu' ? 'vue de jeu' : 'vue entière'} · ${st.label}`), 0.72));
    }
    for (const c of cu) {
      write(`gros-plans/${seed}-${c.name}.jpg`, await composeJpeg(b, STATES.map(st => shots[`gros-plan-${c.name}-${st.key}`]), STATES.map(st => `${seed} · ${c.name} (${c.x}, ${c.y}) · ${st.label}`), 0.72));
    }
    notes[seed] = { closeUps: cu, radius: r2(radius), fluid: await b.evalJs('__herocraft.shading().fluid') };
    console.log(`${seed} : maquette écrite`, JSON.stringify(cu));
  }
  write('maquette.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

// ---------------------------------------------------------------------------------------------------------
// Lisibilité sur captures

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = (p: number[]) => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function hue(p: number[]): number {
  const [r, g, b] = p.map(v => v / 255); const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return -1;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; return h < 0 ? h + 360 : h;
}
function mean5(img: Image, sx: number, sy: number): number[] {
  const acc = [0, 0, 0]; let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const p = pixel(img, Math.round(sx) + dx, Math.round(sy) + dy); acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]; n++; }
  return acc.map(v => v / n);
}

async function lis(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s3,s7,s10,s21,s42').split(',');
  const res: Record<string, { fordDeep: number[]; fordBank: number[]; deepBank: number[]; waterIn: number; waterPx: number; dryIn: number; dryPx: number; lava: number; lavaPx: number }> = {};
  const diag: unknown[] = [];
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const info = await b.evalJs<{ kinds: number[][]; ground: number[][] }>('({ kinds: __herocraft.fluidKinds(), ground: __herocraft.groundKinds() })');
    const H = info.kinds.length, W = info.kinds[0].length;
    const fk = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : info.kinds[y][x] & 3);
    const occupied = (x: number, y: number) => (info.ground[y]?.[x] ?? 0) & 4;
    for (const st of STATES) {
      await setShading(b, st.mode);
      await b.evalJs('__herocraft.groundOnly(true, true)'); await sleep(500);
      for (const [v, name] of VIEWS) {
        await setView(b, v);
        const img = (await b.shoot()).img;
        const pts = await b.evalJs<(null | { x: number; y: number })[][]>(`(() => { const o = []; for (let y = 0; y < ${H}; y++) { const r = []; for (let x = 0; x < ${W}; x++) { const p = __herocraft.gridToScreen(x, y); const t = p && __herocraft.pickTile(p.x, p.y); r.push(p && t && t.x === x && t.y === y ? p : null); } o.push(r); } return o; })()`);
        const k = `${st.key}|${name}`;
        const R = (res[k] ??= { fordDeep: [], fordBank: [], deepBank: [], waterIn: 0, waterPx: 0, dryIn: 0, dryPx: 0, lava: 0, lavaPx: 0 });
        const col = (x: number, y: number) => { const p = pts[y]?.[x]; return p ? mean5(img, p.x, p.y) : null; };
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const a = fk(x, y);
          if (a < 0) continue;
          const ca = col(x, y);
          if (!ca) continue;
          // paires 4-voisines : gué / profond, gué / berge sèche, profond / berge sèche
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            const bk = fk(x + dx, y + dy);
            if (bk < 0 || (dx < 0 || dy < 0) && bk !== 0) continue; // chaque paire fluide / fluide une seule fois
            const cb = col(x + dx, y + dy);
            if (!cb) continue;
            const ct = contrast(luminance(ca), luminance(cb));
            if (a === 1 && bk === 2 || a === 2 && bk === 1) R.fordDeep.push(ct);
            else if (a === 1 && bk === 0 && !occupied(x + dx, y + dy)) R.fordBank.push(ct);
            else if (a === 2 && bk === 0 && !occupied(x + dx, y + dy)) R.deepBank.push(ct);
          }
          // COL-1 : 5×5 px au centre des tuiles ; sèches hors lisière, fluides (surface d'eau)
          let near = false;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (fk(x + dx, y + dy) > 0) near = true;
          const p = pts[y][x]!;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const px = pixel(img, Math.round(p.x) + dx, Math.round(p.y) + dy);
            if (Math.abs(px[0] - 13) <= 2 && Math.abs(px[1] - 18) <= 2 && Math.abs(px[2] - 26) <= 2) continue;
            const h = hue(px), sat = Math.max(...px) - Math.min(...px), inRange = h >= 160 && h <= 260 && sat > 6;
            if (a === 0 && !near && !occupied(x, y)) { R.dryPx++; if (inRange) R.dryIn++; }
            if (a === 1 || a === 2) { R.waterPx++; if (inRange) R.waterIn++; else if (diag.length < 200 && st.mode === 'toon-eau') diag.push({ seed, view: name, tile: [x, y], px }); }
            if (a === 3) { R.lavaPx++; if (inRange) R.lava++; }
          }
        }
      }
      await b.evalJs('__herocraft.groundOnly(false)');
    }
    console.log(`${seed} : mesuré`);
  }
  const L = ['| état | vue | gué / profond : paires ; médiane ; p10 ; ≥ 1,5 | gué / berge : médiane ; p10 | profond / berge : médiane ; p10 | sol sec (hors lisière) dans la gamme de l\'eau | centres d\'eau dans la gamme de l\'eau | lave dans la gamme de l\'eau |', '|---|---|---|---|---|---:|---:|---:|'];
  for (const [k, R] of Object.entries(res)) {
    const [st, v] = k.split('|');
    L.push(`| ${st} | ${v} | ${R.fordDeep.length} ; ${r2(quant(R.fordDeep, 0.5))} ; ${r2(quant(R.fordDeep, 0.1))} ; ${r2((R.fordDeep.filter(c => c >= 1.5).length / Math.max(1, R.fordDeep.length)) * 100)} % | ${r2(quant(R.fordBank, 0.5))} ; ${r2(quant(R.fordBank, 0.1))} | ${r2(quant(R.deepBank, 0.5))} ; ${r2(quant(R.deepBank, 0.1))} | ${R.dryIn} / ${R.dryPx} | ${R.waterIn} / ${R.waterPx} (${r2((R.waterIn / Math.max(1, R.waterPx)) * 100)} %) | ${R.lava} / ${R.lavaPx} |`);
  }
  write('lis/lis.md', L.join('\n') + '\n');
  write('lis/lis.json', JSON.stringify({ seeds, res: Object.fromEntries(Object.entries(res).map(([k, R]) => [k, { ...R, fordDeep: undefined, fordBank: undefined, deepBank: undefined, n: [R.fordDeep.length, R.fordBank.length, R.deepBank.length] }])), pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  writeFileSync(join(tmpdir(), 'a3-eau-lis-diag.json'), JSON.stringify(diag, null, 1));
  console.log(L.join('\n'));
}

// ---------------------------------------------------------------------------------------------------------

async function budget(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s3,s7,s10,s21,s42').split(',');
  const rows: Record<string, unknown>[] = [];
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1&mesure=1`);
    await b.evalJs('__herocraft.camera()');
    for (const st of STATES) {
      const switchMs = await setShading(b, st.mode);
      const row: Record<string, unknown> = { seed, state: st.key, switchMs };
      for (const [v, name] of VIEWS) {
        await setView(b, v, 800);
        row[`drawCalls_${name}`] = (await b.evalJs<{ drawCalls: number }>('__herocraft.camera()')).drawCalls;
      }
      row.shading = await b.evalJs('__herocraft.shading()');
      rows.push(row);
    }
    console.log(`${seed} : mesuré`);
  }
  write('budget/budget.json', JSON.stringify({ rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  const L = ['| graine | draw calls, vue de jeu (d) → (f) | vue entière (d) → (f) | triangles de la surface | textures : terrain ; eau | champ (octets) | construction (ms) |', '|---|---:|---:|---:|---|---:|---:|'];
  for (const seed of seeds) {
    const d = rows.find(r => r.seed === seed && r.state === 'd-sol-net') as any, f = rows.find(r => r.seed === seed && r.state === 'f-eau') as any;
    const mats = f.shading.materials as { name: string; textures: string[] }[];
    const t = (n: string) => { const x = mats.find(m => m.name === n); return x ? `${x.textures.length} (${x.textures.join(', ')})` : '–'; };
    L.push(`| ${seed} | ${d.drawCalls_jeu} → ${f.drawCalls_jeu} | ${d.drawCalls_entiere} → ${f.drawCalls_entiere} | ${f.shading.fluid?.triangles ?? '–'} | ${t('terrain_mat')} ; ${t('fluid_mat')} | ${f.shading.fluid?.fieldBytes ?? '–'} | ${r2(f.shading.fluid?.buildMs ?? NaN)} |`);
  }
  write('budget/budget.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
}

async function main() {
  if (cmd === 'donnees') { donnees(); process.exit(0); }
  const server = await startVite(repo, PORT);
  const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
  const base = `http://127.0.0.1:${PORT}`;
  let code = 0;
  try {
    if (cmd === 'essai') await essai(b, base);
    else if (cmd === 'maquette') await maquette(b, base);
    else if (cmd === 'lis') await lis(b, base);
    else if (cmd === 'budget') await budget(b, base);
    else throw new Error(`commande inconnue : ${cmd}`);
    if (b.pageErrors.some(e => /error/i.test(e) && /shader|compile|glsl/i.test(e))) { console.error('erreurs de shader :', b.pageErrors.slice(0, 5)); code = 1; }
  } catch (e) {
    console.error(e);
    code = 1;
  } finally {
    b.close();
    await server.close();
  }
  process.exit(code);
}

await main();
