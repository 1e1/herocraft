/**
 * Sondes du jalon A4, partie rendu : l'atmosphère affichée ([SPEC-RND-007], maquette ; rapport :
 * tools/probes/reports/a4-rendu/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/a4-rendu.ts <commande> [--chrome <chemin>] [--seeds s1,s2]
 *   pleine <dossier> capture|compare
 *              défaut inchangé au pixel près : 6 graines × 2 vues en pleine résolution (1920×1080, PNG), jeu ouvert
 *              SANS paramètre d'atmosphère (`?seed=<g>&fige=1`) ; `capture` les écrit dans <dossier> (hors du dépôt,
 *              p. ex. $TMPDIR), `compare` refait les captures et compte les pixels qui diffèrent (seuil 0) ; code 1 si
 *              un seul pixel diffère (le bruit du rendu logiciel lui-même se mesure en lançant `compare` avec le code
 *              d'origine : quelques pixels d'un niveau au bord de l'eau).
 *   essai      4 états × 2 vues (s19), PNG dans $TMPDIR (mise au point, rien dans le dépôt)
 *   maquette   s19 et s1 × vue de jeu et vue entière × midi, pluie, brume, nuit, temps figé, cadrage identique : images
 *              séparées et planche côte à côte (JPEG) ; gros plans de nuit (feu de camp, lave) et de brume (creux)
 *   lis        LIS-3 (contraste WCAG praticable / falaise voisine, 5×5 px au centre des tuiles), LIS-4 (même mesure
 *              après simulation de protanopie et de deutéranopie, Machado 2009, sévérité 1), COL-1 (sol sec dans la
 *              gamme de l'eau) et teinte de lave sur sol sec, 6 graines × 4 états, sol seul et scène complète ;
 *              LIS-1 / LIS-2 du cœur sur l'état affiché
 *   budget     draw calls, textures par matériau, programmes compilés, masque de lisibilité (ms), 6 graines × 4 états
 *   gamme      [SPEC-ATM-007] s19 et s1 : nuit, brume, pluie × actuel, franc, fort (planches), deux variantes de pluie,
 *              aube, crépuscule, orage, neige (franc), gros plans feu, lave, banc de brouillard
 *   nuit       témoin de nuit (remplace L6 et, la nuit, LIS-3) : héros, chemin, points clés, rive, midi et nuit × 3 niveaux
 *   franc <dossier> <étiquette>   nuit et brume franches (s19, s1), gros plans (héros loin des feux, rive, chemin et lac
 *              dans la brume), contraste gué / eau profonde (6 graines) : PNG et mesures dans <dossier> hors du dépôt
 *   planche <avant> <après>       planches avant / après dans le dossier de rapport
 * Options : `--sortie <dossier de rapport>` (défaut a4-rendu), `--accent actuel|franc|fort` (lis, essai, budget ; nuit :
 * niveau jugé, défaut franc).
 * Jeu réel (`index.html`), relief par défaut (continu), interface masquée. A1S_PORT : port de Vite (défaut 5193).
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, openGame, setView, sleep, startChrome, startVite, waitReady, type Browser } from './a1-shaders-cdp';
import { decodePng, diffImages, pixel, type Image } from './png';
import { HERO_DISPLAY_HEIGHT as HERO_H } from '../../src/core/movement/gait';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = join(repo, 'tools/probes/reports', arg('--sortie') ?? 'a4-rendu');
/** [SPEC-ATM-007] Niveau d'accentuation appliqué par `lis` et `essai` (`--accent franc`) ; sans option, celui du jeu. */
const ACCENT_ARG = arg('--accent');
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const cmd = process.argv[2];
const REG_SEEDS = ['s1', 's3', 's7', 's10', 's21', 's42'];
const VIEWS = [['suivi', 'jeu'], ['reperage', 'entiere']] as const;
const STATES = ['midi', 'pluie', 'brume', 'nuit'] as const;
type State = (typeof STATES)[number];
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

interface AtmoProbe { choice: string; raw: Record<string, number>; state: Record<string, number>; report: { skeletonMax: number; keyMax: number; heroMax: number; lis1: boolean; lis2: boolean } | null; legibilityMs: number; clear: [number, number, number]; active: boolean }

async function setAtmosphere(b: Browser, s: string, accent = ACCENT_ARG, rain?: string): Promise<AtmoProbe> {
  if (accent) await b.evalJs(`__herocraft.setAccent(${JSON.stringify(accent)})`);
  if (rain) await b.evalJs(`__herocraft.setRain(${JSON.stringify(rain)})`);
  const a = await b.evalJs<AtmoProbe>(`__herocraft.setAtmosphere(${JSON.stringify(s)})`);
  await waitReady(b);
  await sleep(700);
  await frames(b);
  return a;
}

/**
 * Attend que 3 images aient été rendues : une variante de shader neuve se compile pendant une image longue, et une
 * capture faite avant montrerait encore l'image précédente (constaté : fond de midi capturé sous la pluie).
 */
async function frames(b: Browser, n = 3): Promise<void> {
  await b.evalJs(`new Promise(r => { let k = 0; const f = () => (++k >= ${n} ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
}

// ---------------------------------------------------------------------------------------------------------
// Défaut inchangé

async function pleine(b: Browser, base: string): Promise<number> {
  const dir = process.argv[3];
  const mode = process.argv[4];
  if (!dir || (mode !== 'capture' && mode !== 'compare')) throw new Error('usage : pleine <dossier> capture|compare');
  mkdirSync(dir, { recursive: true });
  let failures = 0;
  for (const seed of arg('--seeds')?.split(',') ?? REG_SEEDS) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    for (const [view, name] of VIEWS) {
      await setView(b, view);
      const shot = await b.shoot();
      const file = join(dir, `${seed}-${name}.png`);
      if (mode === 'capture') { writeFileSync(file, shot.png); console.log(`${seed} ${name} : écrite`); continue; }
      if (!existsSync(file)) { failures++; console.log(`${seed} ${name} : RÉFÉRENCE ABSENTE`); continue; }
      const d = diffImages(decodePng(new Uint8Array(readFileSync(file))), shot.img, 0);
      if (d.differing) failures++;
      console.log(`${seed} ${name} : ${d.differing ? 'ÉCART' : 'identique'} — ${d.differing} / ${d.total} pixels différents (écart max ${d.maxDelta})${d.bbox ? `, boîte ${d.bbox.join(',')}` : ''}`);
    }
  }
  if (mode === 'compare') console.log(failures ? `défaut : ${failures} image(s) différente(s)` : `défaut : ${REG_SEEDS.length * VIEWS.length} images identiques au pixel près`);
  return failures ? 1 : 0;
}

// ---------------------------------------------------------------------------------------------------------
// Captures

/** Assemble des PNG en grille (colonnes `cols`), chaque image réduite de `scale`, légendées, en JPEG. */
async function gridJpeg(b: Browser, pngs: Uint8Array[], labels: string[], cols: number, scale: number, quality: number): Promise<Uint8Array> {
  const data = JSON.stringify(pngs.map(p => Buffer.from(p).toString('base64')));
  const url = await b.evalJs<string>(`(async () => {
    const srcs = ${data}; const labels = ${JSON.stringify(labels)}; const cols = ${cols}; const k = ${scale};
    const imgs = await Promise.all(srcs.map(s => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = 'data:image/png;base64,' + s; })));
    const w = Math.round(imgs[0].width * k), h = Math.round(imgs[0].height * k), rows = Math.ceil(imgs.length / cols);
    const c = document.createElement('canvas'); c.width = w * Math.min(cols, imgs.length); c.height = h * rows; const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    imgs.forEach((im, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      g.drawImage(im, x, y, w, h);
      const fs = Math.max(16, Math.round(34 * k));
      g.font = 'bold ' + fs + 'px sans-serif'; g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x + 10, y + 10, g.measureText(labels[i]).width + 20, fs + 16);
      g.fillStyle = '#fff'; g.fillText(labels[i], x + 20, y + 10 + fs + 2);
      g.fillStyle = '#fff'; if (x > 0) g.fillRect(x - 1, y, 2, h); if (y > 0) g.fillRect(x, y - 1, w, 2);
    });
    return c.toDataURL('image/jpeg', ${quality});
  })()`);
  return new Uint8Array(Buffer.from(url.split(',')[1], 'base64'));
}

const STATE_LABEL: Record<State, string> = { midi: 'midi clair (défaut)', pluie: 'pluie (sans précipitations, A5)', brume: 'brume', nuit: 'nuit' };

interface PageMap { width: number; height: number; kinds: number[][]; fluids: number[][]; placements: { id: string; x: number; y: number; rot: number }[]; baseY: number[][] }
async function pageMap(b: Browser): Promise<PageMap> {
  return b.evalJs<PageMap>('(() => { const m = __herocraft.map(); return { width: m.width, height: m.height, kinds: __herocraft.groundKinds(), fluids: __herocraft.fluidKinds(), placements: __herocraft.placements(), baseY: __herocraft.terrain().baseY }; })()');
}

/** Gros plans : feu de camp (ou lanterne), lave (la tuile de lave la plus entourée de lave), creux le plus marqué. */
function spots(m: PageMap): { fire: { x: number; y: number; id: string } | null; lava: { x: number; y: number } | null; hollow: { x: number; y: number; depth: number } | null } {
  const fireP = m.placements.find(p => p.id === 'gen.campfire') ?? m.placements.find(p => /lantern|torch/.test(p.id)) ?? null;
  let lava: { x: number; y: number; n: number } | null = null;
  for (let y = 3; y < m.height - 3; y++) for (let x = 3; x < m.width - 3; x++) {
    if ((m.fluids[y][x] & 3) !== 3) continue;
    let n = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if ((m.fluids[y + dy][x + dx] & 3) === 3) n++;
    if (!lava || n > lava.n) lava = { x, y, n };
  }
  // creux : ancre sèche dont la cote est la plus basse sous la moyenne de son voisinage 13×13 (cotes de pose du héros)
  let hollow: { x: number; y: number; depth: number } | null = null;
  const H = m.baseY.length, W = m.baseY[0].length;
  for (let y = 7; y < H - 7; y++) for (let x = 7; x < W - 7; x++) {
    if ((m.kinds[y][x] & 3) !== 0) continue;
    let s = 0, n = 0; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { s += m.baseY[y + dy][x + dx]; n++; }
    const depth = s / n - m.baseY[y][x];
    if (!hollow || depth > hollow.depth) hollow = { x, y, depth };
  }
  return { fire: fireP ? { x: fireP.x, y: fireP.y, id: fireP.id } : null, lava: lava ? { x: lava.x, y: lava.y } : null, hollow };
}

async function closeUpShot(b: Browser, c: { x: number; y: number }, radius: number): Promise<Uint8Array> {
  await b.evalJs(`__herocraft.closeUp(${c.x}, ${c.y}, ${radius})`); await sleep(900);
  return (await b.shoot()).png;
}

async function essai(b: Browser, base: string) {
  const dir = mkdtempSync(join(tmpdir(), 'a4r-essai-'));
  for (const seed of (arg('--seeds') ?? 's19').split(',')) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    for (const st of (arg('--etats')?.split(',') ?? STATES)) {
      const a = await setAtmosphere(b, st);
      console.log(seed, st, JSON.stringify(a.state), JSON.stringify(a.report));
      for (const [v, name] of VIEWS) { await setView(b, v); writeFileSync(join(dir, `${seed}-${name}-${st}.png`), (await b.shoot()).png); }
    }
  }
  console.log(`essai : ${dir}`);
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
}

async function maquette(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's19,s1').split(',');
  const notes: Record<string, unknown> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const shots: Record<string, Uint8Array> = {};
    const states: Record<string, AtmoProbe> = {};
    for (const st of STATES) {
      states[st] = await setAtmosphere(b, st);
      for (const [v, name] of VIEWS) {
        await setView(b, v);
        shots[`${name}-${st}`] = (await b.shoot()).png;
        write(`${seed}-${name}-${st}.jpg`, await gridJpeg(b, [shots[`${name}-${st}`]], [`${seed} · ${name === 'jeu' ? 'vue de jeu' : 'vue entière'} · ${STATE_LABEL[st]}`], 1, 1, 0.75));
      }
    }
    for (const [, name] of VIEWS) {
      write(`${seed}-${name}-planche.jpg`, await gridJpeg(b, STATES.map(st => shots[`${name}-${st}`]), STATES.map(st => `${seed} · ${name === 'jeu' ? 'jeu' : 'entière'} · ${STATE_LABEL[st]}`), 2, 0.5, 0.8));
    }
    // gros plans : feu et lave de nuit (comparés à midi), brume dans un creux (comparée à midi)
    const m = await pageMap(b);
    const sp = spots(m);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
    const pairs: [string, { x: number; y: number } | null, State][] = [['feu', sp.fire, 'nuit'], ['lave', sp.lava, 'nuit'], ['creux', sp.hollow, 'brume']];
    for (const [name, c, st] of pairs) {
      if (!c) continue;
      const img: Uint8Array[] = [];
      for (const s of ['midi', st] as State[]) { await setAtmosphere(b, s); img.push(await closeUpShot(b, c, radius)); }
      write(`gros-plans/${seed}-${name}-${st}.jpg`, await gridJpeg(b, img, [`${seed} · ${name} (${c.x}, ${c.y}) · midi`, `${seed} · ${name} · ${STATE_LABEL[st]}`], 2, 0.75, 0.78));
      await b.evalJs('__herocraft.closeUp(0, 0, null)'); await sleep(400);
    }
    await setAtmosphere(b, 'midi');
    notes[seed] = { spots: sp, radius: r2(radius), states: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, { raw: v.raw, state: v.state, report: v.report && { skeletonMax: r3(v.report.skeletonMax), keyMax: r3(v.report.keyMax), heroMax: r3(v.report.heroMax), lis1: v.report.lis1, lis2: v.report.lis2 } }])) };
    console.log(`${seed} : maquette écrite`, JSON.stringify(sp));
  }
  write('maquette.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

// ---------------------------------------------------------------------------------------------------------
// LIS-3, LIS-4, COL-1 sur captures

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const unlin = (v: number) => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
const luminance = (p: number[]) => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Simulation de dichromatie (Machado, Oliveira, Fernandes 2009, sévérité 1), en RVB linéaire. */
const CVD: Record<'protanopie' | 'deuteranopie', number[][]> = {
  protanopie: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopie: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]
};
function simulate(p: number[], m: number[][]): number[] {
  const l = p.map(lin);
  return m.map(row => unlin(row[0] * l[0] + row[1] * l[1] + row[2] * l[2]));
}
function hue(p: number[]): number {
  const [r, g, b] = p.map(v => v / 255); const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return -1;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; return h < 0 ? h + 360 : h;
}
/** Moyenne 5×5 px (rgb) autour de (sx, sy), après une transformation par pixel. */
function mean5(img: Image, sx: number, sy: number, f: (p: number[]) => number[] = p => p): number[] {
  const acc = [0, 0, 0]; let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const p = f(pixel(img, Math.round(sx) + dx, Math.round(sy) + dy)); acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]; n++; }
  return acc.map(v => v / n);
}
const quant = (a: number[], q: number) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };
const pct = (cs: number[]) => r2(cs.filter(c => c >= 1.5).length / Math.max(1, cs.length) * 100);

async function lis(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? REG_SEEDS.join(',')).split(',');
  const vision = ['normale', 'protanopie', 'deuteranopie'] as const;
  const all: Record<string, number[]> = {};
  const col: Record<string, { dry: number; inWater: number; lavaLike: number }> = {};
  const core: Record<string, { skeletonMax: number; keyMax: number; heroMax: number; lis1: boolean; lis2: boolean }[]> = {};
  const diag: Record<string, unknown[]> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await pageMap(b);
    const kind = (x: number, y: number) => m.kinds[y]?.[x] ?? -1;
    const pairs: [number, number, number, number][] = [];
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      if (kind(x, y) !== 1) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (kind(x + dx, y + dy) === 0) pairs.push([x + dx, y + dy, x, y]);
    }
    const ptsCache = new Map<string, (null | { x: number; y: number })[][]>();
    for (const st of STATES) {
      const a = await setAtmosphere(b, st);
      if (a.report) (core[st] ??= []).push(a.report);
      const bg = a.clear.map(c => Math.round(c * 255));
      for (const ground of [true, false]) {
        await b.evalJs(`__herocraft.groundOnly(${ground})`); await sleep(500); await frames(b);
        for (const [v, name] of VIEWS) {
          await setView(b, v);
          const img = (await b.shoot()).img;
          const ck = `${v}|${ground}`;
          if (!ptsCache.has(ck)) ptsCache.set(ck, await b.evalJs<(null | { x: number; y: number })[][]>(`(() => { const o = []; for (let y = 0; y < ${m.height}; y++) { const r = []; for (let x = 0; x < ${m.width}; x++) { const p = __herocraft.gridToScreen(x, y); const t = p && __herocraft.pickTile(p.x, p.y); r.push(p && t && t.x === x && t.y === y ? p : null); } o.push(r); } return o; })()`));
          const pts = ptsCache.get(ck)!;
          for (const vis of vision) {
            const f = vis === 'normale' ? undefined : (p: number[]) => simulate(p, CVD[vis]);
            const cs: number[] = [];
            for (const [wx, wy, cx, cy] of pairs) {
              const pa = pts[wy][wx], pc = pts[cy][cx];
              if (!pa || !pc) continue;
              const ct = contrast(luminance(mean5(img, pa.x, pa.y, f)), luminance(mean5(img, pc.x, pc.y, f)));
              cs.push(ct);
              if (ct < 1.5 && ground && vis === 'normale' && name === 'jeu') (diag[`${st}|paires`] ??= []).push({ seed, walk: [wx, wy], cliff: [cx, cy], ct: r2(ct) });
            }
            (all[`${st}|${ground ? 'sol seul' : 'scène complète'}|${name}|${vis}`] ??= []).push(...cs);
          }
          if (!ground) continue;
          // COL-1 : pixels de sol sec libre (hors lisière d'un fluide), 5×5 au centre, teinte 160°–260° saturée ; et teinte de lave
          let dry = 0, inWater = 0, lavaLike = 0;
          for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
            if ((kind(x, y) & 3) === 2 || kind(x, y) & 4) continue;
            let nearFluid = false;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((kind(x + dx, y + dy) & 3) === 2) nearFluid = true;
            if (nearFluid) continue;
            const p = pts[y][x]; if (!p) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
              const px = pixel(img, Math.round(p.x) + dx, Math.round(p.y) + dy);
              if (Math.abs(px[0] - bg[0]) <= 2 && Math.abs(px[1] - bg[1]) <= 2 && Math.abs(px[2] - bg[2]) <= 2) continue; // fond de la scène
              dry++;
              const h = hue(px), mx = Math.max(...px), sat = mx - Math.min(...px);
              if (h >= 160 && h <= 260 && sat > 6) { inWater++; const dk = `${st}|${name}|eau`; if ((diag[dk] ??= []).length < 200) diag[dk].push({ seed, tile: [x, y], px }); }
              if ((h >= 0 && h <= 35 || h >= 345) && mx >= 140 && sat / mx >= 0.55) { lavaLike++; const dk = `${st}|${name}|lave`; if ((diag[dk] ??= []).length < 200) diag[dk].push({ seed, tile: [x, y], px }); }
            }
          }
          const k = `${st}|${name}`;
          col[k] = { dry: (col[k]?.dry ?? 0) + dry, inWater: (col[k]?.inWater ?? 0) + inWater, lavaLike: (col[k]?.lavaLike ?? 0) + lavaLike };
        }
      }
      await b.evalJs('__herocraft.groundOnly(false)');
    }
    await setAtmosphere(b, 'midi');
    console.log(`${seed} : ${pairs.length} paires praticable / falaise`);
  }
  const L = ['### LIS-3 et LIS-4 (paires praticable / falaise voisine ≥ 1,5)', '', '| état | pièces | vue | paires | LIS-3 : médiane | LIS-3 : ≥ 1,5 | LIS-4 protanopie : ≥ 1,5 | LIS-4 deutéranopie : ≥ 1,5 |', '|---|---|---|---:|---:|---:|---:|---:|'];
  for (const st of STATES) for (const g of ['sol seul', 'scène complète']) for (const [, v] of VIEWS) {
    const n = all[`${st}|${g}|${v}|normale`] ?? [];
    L.push(`| ${st} | ${g} | ${v} | ${n.length} | ${r2(quant(n, 0.5))} | ${pct(n)} % | ${pct(all[`${st}|${g}|${v}|protanopie`] ?? [])} % | ${pct(all[`${st}|${g}|${v}|deuteranopie`] ?? [])} % |`);
  }
  L.push('', '### COL-1 (sol sec, sol seul, hors lisière des fluides) et teinte de lave sur sol sec', '', '| état | vue | pixels de sol sec | dans la gamme de l\'eau (160°–260°) | teinte de lave (≤ 35° ou ≥ 345°, saturation ≥ 0,55, max ≥ 140) |', '|---|---|---:|---:|---:|');
  for (const [k, c] of Object.entries(col)) { const [st, v] = k.split('|'); L.push(`| ${st} | ${v} | ${c.dry} | ${c.inWater} (${r2(c.inWater / Math.max(1, c.dry) * 100)} %) | ${c.lavaLike} (${r2(c.lavaLike / Math.max(1, c.dry) * 100)} %) |`); }
  L.push('', '### LIS-1 / LIS-2 du cœur sur l\'état affiché (borné par le masque de chaque carte)', '', '| état | squelette max (≤ 0,25) | point clé max (≤ 0,10) | héros (≤ 0,10) | cartes en règle |', '|---|---:|---:|---:|---:|');
  for (const st of STATES) {
    const rs = core[st] ?? [];
    L.push(`| ${st} | ${r3(Math.max(0, ...rs.map(r => r.skeletonMax)))} | ${r3(Math.max(0, ...rs.map(r => r.keyMax)))} | ${r3(Math.max(0, ...rs.map(r => r.heroMax)))} | ${rs.filter(r => r.lis1 && r.lis2).length} / ${rs.length} |`);
  }
  const sfx = ACCENT_ARG ? `-${ACCENT_ARG}` : '';
  write(`lis/lis${sfx}.md`, L.join('\n') + '\n');
  write(`lis/lis${sfx}.json`, JSON.stringify({ seeds, core, col, counts: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { n: v.length, atLeast15: pct(v), median: r2(quant(v, 0.5)), p10: r2(quant(v, 0.1)) }])), pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  writeFileSync(join(tmpdir(), 'a4-rendu-lis-diag.json'), JSON.stringify(diag, null, 1));
  console.log(L.join('\n'));
}

// ---------------------------------------------------------------------------------------------------------

async function budget(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? REG_SEEDS.join(',')).split(',');
  const rows: Record<string, any>[] = [];
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1&mesure=1`);
    for (const st of STATES) {
      const before = await b.evalJs<{ shaderCompileCount: number | null }>('__herocraft.shading()');
      const t0 = Date.now();
      const a = await setAtmosphere(b, st);
      const switchMs = Date.now() - t0;
      const row: Record<string, any> = { seed, state: st, switchMs, active: a.active, legibilityMs: a.legibilityMs };
      for (const [v, name] of VIEWS) { await setView(b, v, 800); row[`drawCalls_${name}`] = (await b.evalJs<{ drawCalls: number }>('__herocraft.camera()')).drawCalls; }
      const sh = await b.evalJs<{ shaderCompileCount: number | null; materials: { name: string; textures: string[] }[] }>('__herocraft.shading()');
      row.programs = sh.shaderCompileCount;
      row.newPrograms = (sh.shaderCompileCount ?? 0) - (before.shaderCompileCount ?? 0);
      row.textures = Object.fromEntries(sh.materials.filter(x => /terrain_mat|kit_atlas|fluid_mat/.test(x.name)).map(x => [x.name, x.textures.length]));
      rows.push(row);
    }
    console.log(`${seed} : mesuré`);
  }
  const L = ['| état | brume ou nuages (défine HC_BOARD_ATMOS) | draw calls, vue de jeu | draw calls, vue entière | textures terrain / kit / eau | programmes compilés au total (après l\'état) | programmes ajoutés par l\'état | bascule jusqu\'à la scène prête (ms, moyenne) |', '|---|---|---:|---:|---|---:|---:|---:|'];
  for (const st of STATES) {
    const rs = rows.filter(r => r.state === st);
    const mm = (k: string) => `${Math.min(...rs.map(r => r[k]))}–${Math.max(...rs.map(r => r[k]))}`;
    const t = rs[0].textures;
    L.push(`| ${st} | ${rs[0].active ? 'oui' : 'non'} | ${mm('drawCalls_jeu')} | ${mm('drawCalls_entiere')} | ${t.terrain_mat ?? '–'} / ${t.kit_atlas ?? '–'} / ${t.fluid_mat ?? '–'} | ${mm('programs')} | ${mm('newPrograms')} | ${Math.round(rs.reduce((s, r) => s + r.switchMs, 0) / rs.length)} |`);
  }
  const lg = rows.map(r => r.legibilityMs);
  L.push('', `Masque de lisibilité (cœur, une fois par carte, navigateur) : ${r2(Math.min(...lg))} à ${r2(Math.max(...lg))} ms.`);
  write('budget/budget.md', L.join('\n') + '\n');
  write('budget/budget.json', JSON.stringify({ rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  console.log(L.join('\n'));
}


// ---------------------------------------------------------------------------------------------------------
// [SPEC-ATM-007] Accentuation : gamme de réglages (actuel, franc, fort), variantes de pluie, états d'exploration

const LEVELS = ['actuel', 'franc', 'fort'] as const;
const VIEW_LABEL = { jeu: 'jeu', entiere: 'entière' } as const;

async function gamme(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's19,s1').split(',');
  const notes: Record<string, unknown> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await pageMap(b);
    const sp = spots(m);
    const st: Record<string, unknown> = {};
    // trois niveaux par état, même cadrage
    for (const state of ['nuit', 'brume', 'pluie'] as const) {
      const shots: Record<string, Uint8Array> = {};
      for (const lv of LEVELS) {
        const a = await setAtmosphere(b, state, lv, 'averses');
        st[`${state}-${lv}`] = { state: a.state, report: a.report };
        for (const [v, name] of VIEWS) {
          await setView(b, v);
          shots[`${name}-${lv}`] = (await b.shoot()).png;
          if (lv === 'franc') write(`${seed}-${name}-${state}-franc.jpg`, await gridJpeg(b, [shots[`${name}-${lv}`]], [`${seed} · ${VIEW_LABEL[name]} · ${state} · franc`], 1, 1, 0.75));
        }
      }
      for (const [, name] of VIEWS) write(`${seed}-${name}-${state}-niveaux.jpg`, await gridJpeg(b, LEVELS.map(lv => shots[`${name}-${lv}`]), LEVELS.map(lv => `${seed} · ${VIEW_LABEL[name]} · ${state} · ${lv}`), 3, 0.5, 0.8));
    }
    // deux variantes de pluie (niveau franc)
    {
      const shots: Uint8Array[] = [], labels: string[] = [];
      for (const rv of ['averses', 'voile']) {
        await setAtmosphere(b, 'pluie', 'franc', rv);
        for (const [v, name] of VIEWS) { await setView(b, v); shots.push((await b.shoot()).png); labels.push(`${seed} · ${VIEW_LABEL[name]} · pluie franc · ${rv}`); }
      }
      write(`${seed}-pluie-variantes.jpg`, await gridJpeg(b, shots, labels, 2, 0.5, 0.8));
      await b.evalJs('__herocraft.setRain("averses")');
    }
    // aube, crépuscule, orage, neige (franc, vue de jeu)
    {
      const shots: Uint8Array[] = [], labels: string[] = [];
      await setView(b, 'suivi');
      for (const e of ['aube', 'crepuscule', 'orage', 'neige']) {
        const a = await setAtmosphere(b, e, 'franc');
        st[`${e}-franc`] = { state: a.state, report: a.report };
        shots.push((await b.shoot()).png); labels.push(`${seed} · jeu · ${e} · franc`);
      }
      write(`${seed}-exploration.jpg`, await gridJpeg(b, shots, labels, 2, 0.5, 0.8));
    }
    // gros plans : feu et lave de nuit, banc de brouillard (brume), trois niveaux
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
    const cps: [string, { x: number; y: number } | null, string][] = [['feu', sp.fire, 'nuit'], ['lave', sp.lava, 'nuit'], ['brouillard', sp.hollow, 'brume']];
    for (const [name, c, state] of cps) {
      if (!c) continue;
      const img: Uint8Array[] = [];
      for (const lv of LEVELS) { await setAtmosphere(b, state, lv); img.push(await closeUpShot(b, c, radius)); }
      write(`gros-plans/${seed}-${name}-${state}.jpg`, await gridJpeg(b, img, LEVELS.map(lv => `${seed} · ${name} (${c.x}, ${c.y}) · ${state} · ${lv}`), 3, 0.5, 0.8));
      await b.evalJs('__herocraft.closeUp(0, 0, null)'); await sleep(400);
    }
    await setAtmosphere(b, 'midi', 'actuel');
    notes[seed] = { spots: sp, states: st };
    console.log(`${seed} : gamme écrite`);
  }
  write('gamme.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

/**
 * Témoin de nuit (remplace L6, « bande haute ≥ 60 % de midi ») : ce qui doit rester trouvable la nuit, mesuré sur
 * captures, 6 graines, vue de jeu et vue entière, à midi (référence) et de nuit aux trois niveaux :
 * - héros : contraste de luminance entre ses pixels (image avec et sans lui : personnage, ombre, flaque et anneau) et ce
 *   qu'il cache ;
 * - chemin principal : tuiles du squelette (masque ≥ 170) / tuile praticable voisine hors chemin, sol seul ;
 * - objectif, sorties, départ, portes (masque 255) / anneau des tuiles voisines hors point clé, sol seul ;
 * - rive : tuile d'eau / tuile sèche voisine, sol seul (surface de l'eau gardée).
 * Contraste WCAG de moyennes 5×5 px au centre des tuiles visibles. Proposition de seuil : médiane de nuit ≥ 85 % de celle
 * de midi pour chaque élément, et héros ≥ 1,5 (code 1 sinon, au niveau `--accent`, défaut franc).
 */
/**
 * [SPEC-RND-007] Seuils du témoin de nuit (décision du 24/12/2026, conséquence du niveau franc ; remplace LIS-3 la nuit) :
 * héros (avec ombre, flaque et anneau) / ce qu'il cache ≥ 1,25 (contraste WCAG, médiane) ; chemin, points clés, rive :
 * contraste médian ≥ une part de celui de midi sur les mêmes tuiles.
 */
const NIGHT_WITNESS = { hero: 1.25, chemin: 0.9, 'points clés': 0.95, rive: 0.8 } as const;

async function nuit(b: Browser, base: string): Promise<number> {
  const seeds = (arg('--seeds') ?? REG_SEEDS.join(',')).split(',');
  const target = arg('--accent') ?? 'franc';
  const runs: [string, string][] = [['midi', 'actuel'], ['nuit', 'actuel'], ['nuit', 'franc'], ['nuit', 'fort']];
  const acc: Record<string, Record<string, number[]>> = {};
  const push = (run: string, k: string, v: number) => ((acc[run] ??= {})[k] ??= []).push(v);
  /** Héros : contraste entre ses pixels (image avec et sans lui) et ce qu'il cache, scène complète. */
  const heroContrast = async (run: string, name: string) => {
          const withHero = (await b.shoot()).img;
          await b.evalJs('__herocraft.hideHero ? __herocraft.hideHero(true) : __herocraft.heroScale(0.001)'); await sleep(400); await frames(b);
          const without = (await b.shoot()).img;
          await b.evalJs(`__herocraft.hideHero ? __herocraft.hideHero(false) : __herocraft.heroScale(${HERO_H})`); await sleep(300); await frames(b);
          const hp: number[] = [0, 0, 0], bp: number[] = [0, 0, 0]; let n = 0;
          for (let i = 0; i < withHero.data.length; i += 4) {
            const d = Math.abs(withHero.data[i] - without.data[i]) + Math.abs(withHero.data[i + 1] - without.data[i + 1]) + Math.abs(withHero.data[i + 2] - without.data[i + 2]);
            if (d < 24) continue;
            for (let c = 0; c < 3; c++) { hp[c] += withHero.data[i + c]; bp[c] += without.data[i + c]; }
            n++;
          }
          if (n > 20) push(run, `héros|${name}`, contrast(luminance(hp.map(x => x / n)), luminance(bp.map(x => x / n))));
  };
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await pageMap(b);
    const path = await b.evalJs<number[][]>('__herocraft.boardPath()');
    const kind = (x: number, y: number) => m.kinds[y]?.[x] ?? -1;
    const walk = (x: number, y: number) => kind(x, y) === 0;
    const pts: Record<string, (null | { x: number; y: number })[][]> = {};
    for (const [st, lv] of runs) {
      const run = `${st}-${lv}`;
      await setAtmosphere(b, st, lv);
      for (const [v, name] of VIEWS) {
        await setView(b, v);
        await heroContrast(run, name);
        // sol seul (surface de l'eau gardée)
        await b.evalJs('__herocraft.groundOnly(true, true)'); await sleep(500); await frames(b);
        const img = (await b.shoot()).img;
        if (!pts[v]) pts[v] = await b.evalJs<(null | { x: number; y: number })[][]>(`(() => { const o = []; for (let y = 0; y < ${m.height}; y++) { const r = []; for (let x = 0; x < ${m.width}; x++) { const p = __herocraft.gridToScreen(x, y); const t = p && __herocraft.pickTile(p.x, p.y); r.push(p && t && t.x === x && t.y === y ? p : null); } o.push(r); } return o; })()`);
        const P = pts[v];
        const L = (x: number, y: number) => { const p = P[y]?.[x]; return p ? luminance(mean5(img, p.x, p.y)) : null; };
        for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) {
          const here = L(x, y); if (here === null) continue;
          const pv = path[y][x];
          if (walk(x, y) && pv >= 170 && pv < 255) {
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (walk(x + dx, y + dy) && path[y + dy][x + dx] < 60) { const o = L(x + dx, y + dy); if (o !== null) push(run, `chemin|${name}`, contrast(here, o)); }
          }
          if (pv === 255 && walk(x, y)) {
            const ring: number[] = [];
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && walk(x + dx, y + dy) && (path[y + dy]?.[x + dx] ?? 255) < 170) { const o = L(x + dx, y + dy); if (o !== null) ring.push(o); }
            if (ring.length) push(run, `points clés|${name}`, contrast(here, ring.reduce((a, c) => a + c, 0) / ring.length));
          }
          if ((m.fluids[y][x] & 3) === 1 || (m.fluids[y][x] & 3) === 2) {
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (walk(x + dx, y + dy) && (m.fluids[y + dy][x + dx] & 3) === 0) { const o = L(x + dx, y + dy); if (o !== null) push(run, `rive|${name}`, contrast(here, o)); }
          }
        }
        await b.evalJs('__herocraft.groundOnly(false)'); await sleep(300);
      }
    }
    // héros loin de toute lumière (deuxième mesure par graine et par vue)
    const spawn = await b.evalJs<{ x: number; y: number }>('__herocraft.hero()');
    const far = (await francSpots(b, m)).hero;
    await b.evalJs(`__herocraft.placeHero(${far.x}, ${far.y})`); await sleep(500);
    for (const [st, lv] of runs) {
      await setAtmosphere(b, st, lv);
      for (const [v, name] of VIEWS) { await setView(b, v); await heroContrast(`${st}-${lv}`, name); }
    }
    await b.evalJs(`__herocraft.placeHero(${spawn.x}, ${spawn.y})`);
    await setAtmosphere(b, 'midi', 'actuel');
    console.log(`${seed} : nuit mesurée`);
  }
  const keys = ['héros', 'chemin', 'points clés', 'rive'];
  const med = (a: number[] | undefined) => (a && a.length ? quant(a, 0.5) : NaN);
  const Lines = ['| élément | vue | midi (réf.) | nuit actuel | nuit franc | nuit fort | mesures (midi) |', '|---|---|---:|---:|---:|---:|---:|'];
  let fail = 0;
  for (const k of keys) for (const [, v] of VIEWS) {
    const ref = med(acc['midi-actuel']?.[`${k}|${v}`]);
    const cells = runs.map(([st, lv]) => {
      const x = med(acc[`${st}-${lv}`]?.[`${k}|${v}`]);
      return `${r2(x)} (${Math.round((x / ref) * 100)} %)`;
    });
    const t = med(acc[`nuit-${target}`]?.[`${k}|${v}`]);
    const ok = k === 'héros' ? t >= NIGHT_WITNESS.hero : t >= NIGHT_WITNESS[k as 'chemin' | 'points clés' | 'rive'] * ref;
    if (!ok) fail++;
    Lines.push(`| ${k} | ${v} | ${cells.join(' | ')} | ${acc['midi-actuel']?.[`${k}|${v}`]?.length ?? 0} |`);
  }
  Lines.push('', `Contraste WCAG médian (entre parenthèses : part de midi). Témoin de nuit (décision du 24/12/2026), niveau ${target} : héros ≥ ${NIGHT_WITNESS.hero} ; chemin ≥ ${NIGHT_WITNESS.chemin * 100} %, points clés ≥ ${NIGHT_WITNESS['points clés'] * 100} %, rive ≥ ${NIGHT_WITNESS.rive * 100} % de midi. ${fail ? `${fail} critère(s) non tenu(s).` : 'Tous tenus.'}`);
  write(`nuit/nuit.md`, Lines.join('\n') + '\n');
  write(`nuit/nuit.json`, JSON.stringify({ seeds, medians: Object.fromEntries(Object.entries(acc).map(([r, o]) => [r, Object.fromEntries(Object.entries(o).map(([k, a]) => [k, { n: a.length, median: r2(med(a)), p10: r2(quant(a, 0.1)) }]))])), pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  console.log(Lines.join('\n'));
  return fail ? 1 : 0;
}


// ---------------------------------------------------------------------------------------------------------
// [SPEC-RND-007] Niveau franc corrigé (24/12/2026) : captures avant / après et contraste gué / eau profonde

/** Lieux des gros plans du niveau franc : ancre loin de toute lumière, rive (gué de préférence), chemin bas, lac. */
async function francSpots(b: Browser, m: PageMap) {
  const clr = await b.evalJs<number[][]>('__herocraft.map().clearance');
  const lights = m.placements.filter(p => /campfire|lantern|torch|brazier/.test(p.id)).map(p => [p.x, p.y]);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if ((m.fluids[y][x] & 3) === 3) lights.push([x, y]);
  const dLight = (x: number, y: number) => Math.min(99, ...lights.map(([a, c]) => Math.hypot(a - x, c - y)));
  const path = await b.evalJs<number[][]>('__herocraft.boardPath()');
  let hero = { x: 10, y: 10, d: -1 }, shore = { x: 10, y: 10, s: -1 }, lake = { x: 10, y: 10, n: -1 }, lane = { x: 10, y: 10, s: -Infinity };
  for (let y = 4; y < m.height - 5; y++) for (let x = 4; x < m.width - 5; x++) {
    const water = (xx: number, yy: number) => (m.fluids[yy]?.[xx] ?? 0) & 3;
    if ((clr[y]?.[x] ?? 0) >= 2 && m.kinds[y][x] === 0 && (path[y][x] ?? 0) >= 170) { const d = dLight(x, y); if (d > hero.d) hero = { x, y, d }; }
    if (water(x, y) === 1 || water(x, y) === 2) {
      let land = 0, ford = 0, deep = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const w = water(x + dx, y + dy); if (w === 0) land++; else if (w === 1) ford++; else if (w === 2) deep++; }
      const sc = Math.min(land, 8) + Math.min(ford, 8) + Math.min(deep, 8);
      if (sc > shore.s) shore = { x, y, s: sc };
      let n = 0; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (water(x + dx, y + dy)) n++;
      if (n > lake.n) lake = { x, y, n };
    }
    if ((path[y][x] ?? 0) >= 170 && m.kinds[y][x] === 0) { const s2 = -(m.baseY[Math.min(y, m.baseY.length - 1)]?.[Math.min(x, m.baseY[0].length - 1)] ?? 0); if (s2 > lane.s) lane = { x, y, s: s2 }; }
  }
  return { hero, shore, lake, lane };
}

/** Contraste WCAG médian gué / eau profonde voisins (centres des tuiles, 5×5 px), sol seul et surface de l'eau gardée. */
async function fordDeepContrast(b: Browser, m: PageMap, v: 'suivi' | 'reperage'): Promise<number[]> {
  await setView(b, v);
  await b.evalJs('__herocraft.groundOnly(true, true)'); await sleep(500); await frames(b);
  const img = (await b.shoot()).img;
  const P = await b.evalJs<(null | { x: number; y: number })[][]>(`(() => { const o = []; for (let y = 0; y < ${m.height}; y++) { const r = []; for (let x = 0; x < ${m.width}; x++) { const p = __herocraft.gridToScreen(x, y); const t = p && __herocraft.pickTile(p.x, p.y); r.push(p && t && t.x === x && t.y === y ? p : null); } o.push(r); } return o; })()`);
  const out: number[] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if ((m.fluids[y][x] & 3) !== 1 || !P[y][x]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if ((m.fluids[y + dy]?.[x + dx] ?? 0) % 4 !== 2 || !P[y + dy][x + dx]) continue;
      const a = P[y][x]!, c = P[y + dy][x + dx]!;
      out.push(contrast(luminance(mean5(img, a.x, a.y)), luminance(mean5(img, c.x, c.y))));
    }
  }
  await b.evalJs('__herocraft.groundOnly(false)'); await sleep(300);
  return out;
}

/** `franc <dossier> <étiquette>` : PNG nuit et brume (franc), gros plans, contraste gué / profond, dans <dossier>. */
async function franc(b: Browser, base: string) {
  const dir = process.argv[3];
  const tag = process.argv[4] ?? 'apres';
  if (!dir) throw new Error('usage : franc <dossier> <étiquette>');
  mkdirSync(dir, { recursive: true });
  const notes: Record<string, unknown> = {};
  for (const seed of (arg('--seeds') ?? 's19,s1').split(',')) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await pageMap(b);
    const sp = await francSpots(b, m);
    for (const st of ['nuit', 'brume']) {
      await setAtmosphere(b, st, 'franc');
      for (const [v, name] of VIEWS) { await setView(b, v); writeFileSync(join(dir, `${seed}-${name}-${st}.png`), (await b.shoot()).png); }
    }
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.4;
    const cps: [string, string, { x: number; y: number }][] = [['heros', 'nuit', sp.hero], ['rive', 'nuit', sp.shore], ['chemin', 'brume', sp.lane], ['lac', 'brume', sp.lake]];
    for (const [name, st, c] of cps) {
      await setAtmosphere(b, st, 'franc');
      if (name === 'heros') { await b.evalJs(`__herocraft.placeHero(${c.x}, ${c.y})`); await sleep(500); }
      writeFileSync(join(dir, `${seed}-gros-plan-${name}.png`), await closeUpShot(b, { x: c.x + 1, y: c.y + 1 }, radius));
      await b.evalJs('__herocraft.closeUp(0, 0, null)'); await sleep(400);
    }
    notes[seed] = { spots: sp };
  }
  // contraste gué / eau profonde dans la brume franche, 6 graines
  const fd: Record<string, number[]> = {};
  for (const seed of REG_SEEDS) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await pageMap(b);
    for (const st of ['midi', 'brume']) {
      await setAtmosphere(b, st, 'franc');
      for (const [v, name] of VIEWS) (fd[`${st}|${name}`] ??= []).push(...await fordDeepContrast(b, m, v));
    }
  }
  const summary = Object.fromEntries(Object.entries(fd).map(([k, a]) => [k, { n: a.length, median: r2(quant(a, 0.5)), p10: r2(quant(a, 0.1)), atLeast12: pct12(a) }]));
  writeFileSync(join(dir, `mesures-${tag}.json`), JSON.stringify({ notes, fordDeep: summary, pageErrors: b.pageErrors.slice(0, 20) }, null, 1));
  console.log(tag, JSON.stringify(summary));
}
const pct12 = (cs: number[]) => r2(cs.filter(c => c >= 1.2).length / Math.max(1, cs.length) * 100);

/** `planche <dossier avant> <dossier après>` : avant / après côte à côte, JPEG dans le dossier de rapport. */
async function planche(b: Browser, base: string) {
  const [before, after] = [process.argv[3], process.argv[4]];
  await b.navigate(`${base}/?seed=s1&fige=1`); await sleep(3000);
  for (const seed of (arg('--seeds') ?? 's19,s1').split(',')) {
    for (const st of ['nuit', 'brume']) for (const name of ['jeu', 'entiere']) {
      const f = `${seed}-${name}-${st}.png`;
      write(`${seed}-${name}-${st}.jpg`, await gridJpeg(b, [readFileSync(join(before, f)), readFileSync(join(after, f))].map(x => new Uint8Array(x)), [`${seed} · ${name === 'jeu' ? 'jeu' : 'entière'} · ${st} franc · avant (f2899e5)`, `${seed} · ${name === 'jeu' ? 'jeu' : 'entière'} · ${st} franc · après`], 2, 0.5, 0.8));
    }
    for (const name of ['heros', 'rive', 'chemin', 'lac']) {
      const f = `${seed}-gros-plan-${name}.png`;
      write(`gros-plans/${seed}-${name}.jpg`, await gridJpeg(b, [readFileSync(join(before, f)), readFileSync(join(after, f))].map(x => new Uint8Array(x)), [`${seed} · ${name} · avant`, `${seed} · ${name} · après`], 2, 0.5, 0.8));
    }
  }
}

async function main() {
  const server = await startVite(repo, PORT);
  const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
  const base = `http://127.0.0.1:${PORT}`;
  let code = 0;
  try {
    if (cmd === 'pleine') code = await pleine(b, base);
    else if (cmd === 'essai') await essai(b, base);
    else if (cmd === 'maquette') await maquette(b, base);
    else if (cmd === 'lis') await lis(b, base);
    else if (cmd === 'budget') await budget(b, base);
    else if (cmd === 'gamme') await gamme(b, base);
    else if (cmd === 'nuit') code = await nuit(b, base);
    else if (cmd === 'franc') await franc(b, base);
    else if (cmd === 'planche') await planche(b, base);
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
