/**
 * Sondes du jalon A2, étape 1 : sol net sans texture d'image ([SPEC-TEX-002], rapport :
 * tools/probes/reports/a2-sol/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/a2-sol.ts <commande> [--chrome <chemin>] [--seeds s1,s2]
 *   essai      (c) et (d) en vue de jeu et vue entière, PNG dans $TMPDIR (mise au point, rien dans le dépôt)
 *   maquette   2 graines × 2 vues × (c) toon + cartes, (d) toon + cartes + sol net, cadrage identique, temps figé,
 *              côte à côte, plus 3 gros plans par graine (limite de biome, chemin, falaise) → JPEG
 *   lis        LIS-3 (contraste de luminance WCAG, praticable / falaise voisine, moyenne 5×5 px au centre des
 *              tuiles) et COL-1 sur captures (pixels de sol sec dans la gamme de l'eau), 6 graines, (c) et (d),
 *              sol seul (pièces masquées) et scène complète
 *   budget     draw calls, textures par matériau, mémoire, temps de bascule jusqu'à la scène prête, 6 graines
 * Jeu réel (`index.html`), relief par défaut (continu), `?seed=<graine>&fige=1`, 1920×1080, interface masquée.
 * A1S_PORT : port de Vite (défaut 5193).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, composeJpeg, openGame, setView, sleep, startChrome, startVite, waitReady, type Browser } from './a1-shaders-cdp';
import { pixel, type Image } from './png';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports', process.argv.includes('--sortie') ? process.argv[process.argv.indexOf('--sortie') + 1] : 'a2-sol');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const cmd = process.argv[2];
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const r2 = (v: number) => Math.round(v * 100) / 100;

type View = 'suivi' | 'reperage';
const VIEWS: [View, string][] = [['suivi', 'jeu'], ['reperage', 'entiere']];
const ALL_STATES = [
  { key: 'c-toon-cartes', mode: 'toon-cartes', label: '(c) toon + cartes' },
  { key: 'd-sol-net', mode: 'toon-sol', label: '(d) toon + cartes + sol net' },
  { key: 'e-sol-net-biomes', mode: 'toon-sol-biomes', label: '(d\') sol net, biomes nets' }
] as const;
// `--etats toon-eau,actuel` : mesurer d'autres modes (rendu par défaut) ; sans option, les trois états de la maquette A2
const STATES: readonly { key: string; mode: string; label: string }[] = arg('--etats') ? arg('--etats')!.split(',').map(m => ({ key: m, mode: m, label: m })) : ALL_STATES;

async function setShading(b: Browser, mode: string): Promise<number> {
  const t0 = Date.now();
  await b.evalJs(`__herocraft.setShading(${JSON.stringify(mode)})`);
  await waitReady(b);
  const ms = Date.now() - t0;
  await sleep(600);
  return ms;
}

// ---------------------------------------------------------------------------------------------------------
// Choix des gros plans (données de la carte lues dans la page)

interface MapInfo { width: number; height: number; kinds: number[][]; biomes: string[][]; path: number[][] }

async function mapInfo(b: Browser): Promise<MapInfo> {
  return b.evalJs<MapInfo>('(() => { const m = __herocraft.map(); return { width: m.width, height: m.height, kinds: __herocraft.groundKinds(), biomes: __herocraft.tileBiomes(), path: __herocraft.boardPath() }; })()');
}

/** Tuile au centre d'une fenêtre 9×9 qui maximise `score`, loin des bords. */
function best(m: MapInfo, score: (x: number, y: number) => number): { x: number; y: number; score: number } {
  let r = { x: Math.floor(m.width / 2), y: Math.floor(m.height / 2), score: -Infinity };
  for (let y = 6; y < m.height - 6; y++) for (let x = 6; x < m.width - 6; x++) { const s = score(x, y); if (s > r.score) r = { x, y, score: s }; }
  return r;
}
function windowCount(m: MapInfo, x: number, y: number, rad: number, f: (x: number, y: number) => boolean): number {
  let n = 0;
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (f(x + dx, y + dy)) n++;
  return n;
}

function closeUps(m: MapInfo): { name: string; x: number; y: number }[] {
  const kind = (x: number, y: number) => m.kinds[y]?.[x] ?? 2;
  const dry = (x: number, y: number) => (kind(x, y) & 3) !== 2;
  const occ = (x: number, y: number) => (kind(x, y) & 4) !== 0;
  const cliff = (x: number, y: number) => (kind(x, y) & 3) === 1;
  const onPath = (x: number, y: number) => (m.path[y]?.[x] ?? 0) >= 170;
  const N = 81;
  // limite de biome : deux biomes équilibrés dans la fenêtre, sol sec, peu de pièces
  const biome = best(m, (x, y) => {
    const counts = new Map<string, number>();
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const b = m.biomes[y + dy][x + dx]; counts.set(b, (counts.get(b) ?? 0) + 1); }
    const v = [...counts.values()].sort((a, c) => c - a);
    return (v.length >= 2 ? Math.min(v[0], v[1]) / N : 0) * 2 + windowCount(m, x, y, 4, dry) / N - windowCount(m, x, y, 4, occ) / N - windowCount(m, x, y, 4, onPath) / N;
  });
  // chemin : chemin et hors chemin à parts égales, sec, peu de pièces
  const path = best(m, (x, y) => {
    const p = windowCount(m, x, y, 4, onPath) / N;
    return (onPath(x, y) ? 0.5 : 0) + 1 - Math.abs(p - 0.4) * 2 + windowCount(m, x, y, 4, dry) / N - windowCount(m, x, y, 4, occ) / N * 1.5;
  });
  // falaise : le plus de falaises avec du praticable autour
  const cl = best(m, (x, y) => {
    const c = windowCount(m, x, y, 4, cliff) / N;
    return Math.min(c, 0.35) * 3 + windowCount(m, x, y, 4, (a, b) => dry(a, b) && !cliff(a, b)) / N - windowCount(m, x, y, 4, occ) / N;
  });
  return [{ name: 'biome', ...biome }, { name: 'chemin', ...path }, { name: 'falaise', ...cl }];
}

// ---------------------------------------------------------------------------------------------------------

async function essai(b: Browser, base: string) {
  const dir = mkdtempSync(join(tmpdir(), 'a2-sol-essai-'));
  for (const seed of (arg('--seeds') ?? 's1').split(',')) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    for (const st of STATES) {
      await setShading(b, st.mode);
      for (const [v, name] of VIEWS) { await setView(b, v); writeFileSync(join(dir, `${seed}-${name}-${st.key}.png`), (await b.shoot()).png); }
    }
    const m = await mapInfo(b);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.6;
    for (const c of closeUps(m)) {
      await b.evalJs(`__herocraft.closeUp(${c.x}, ${c.y}, ${radius})`); await sleep(900);
      writeFileSync(join(dir, `${seed}-gros-plan-${c.name}.png`), (await b.shoot()).png);
    }
    await b.evalJs('__herocraft.closeUp(0, 0, null)');
  }
  console.log(`essai : ${dir}`);
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
}

async function maquette(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s2').split(',');
  const notes: Record<string, unknown> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    await setShading(b, 'toon-cartes'); // masque de chemin calculé : il sert au choix des gros plans
    const m = await mapInfo(b);
    const cu = closeUps(m);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.6;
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
      write(`gros-plans/${seed}-${c.name}.jpg`, await composeJpeg(b, STATES.map(st => shots[`gros-plan-${c.name}-${st.key}`]), STATES.map(st => `${seed} · gros plan ${c.name} (${c.x}, ${c.y}) · ${st.label}`), 0.72));
    }
    notes[seed] = { closeUps: cu, radius: r2(radius) };
    console.log(`${seed} : maquette écrite`, JSON.stringify(cu));
  }
  write('maquette.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

// ---------------------------------------------------------------------------------------------------------
// LIS-3 et COL-1 sur captures

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = (p: number[]) => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function hue(p: number[]): number {
  const [r, g, b] = p.map(v => v / 255); const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return -1;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; return h < 0 ? h + 360 : h;
}
/** Moyenne 5×5 px (rgb) autour de (sx, sy). */
function mean5(img: Image, sx: number, sy: number): number[] {
  const acc = [0, 0, 0]; let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const p = pixel(img, Math.round(sx) + dx, Math.round(sy) + dy); acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]; n++; }
  return acc.map(v => v / n);
}
const quant = (a: number[], q: number) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };

async function lis(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s3,s7,s10,s21,s42').split(',');
  const rows: Record<string, unknown>[] = [];
  const all: Record<string, number[]> = {};
  const col: Record<string, { dry: number; inWater: number }> = {};
  const diag: Record<string, unknown[]> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    const m = await mapInfo(b);
    const kind = (x: number, y: number) => m.kinds[y]?.[x] ?? -1;
    // paires 4-voisines (praticable libre, falaise libre), et tuiles sèches libres pour COL-1
    const pairs: [number, number, number, number][] = [];
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      if (kind(x, y) !== 1) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (kind(x + dx, y + dy) === 0) pairs.push([x + dx, y + dy, x, y]);
    }
    for (const st of STATES) {
      await setShading(b, st.mode);
      for (const ground of [true, false]) {
        await b.evalJs(`__herocraft.groundOnly(${ground})`); await sleep(500);
        for (const [v, name] of VIEWS) {
          await setView(b, v);
          const img = (await b.shoot()).img;
          // centre de chaque tuile à l'écran, gardé seulement s'il est visible : le rayon lancé par ce pixel retombe sur la tuile
          // (en vue rasante, une pente au premier plan peut masquer le centre d'une tuile voisine)
          const pts = await b.evalJs<(null | { x: number; y: number })[][]>(`(() => { const o = []; for (let y = 0; y < ${m.height}; y++) { const r = []; for (let x = 0; x < ${m.width}; x++) { const p = __herocraft.gridToScreen(x, y); const t = p && __herocraft.pickTile(p.x, p.y); r.push(p && t && t.x === x && t.y === y ? p : null); } o.push(r); } return o; })()`);
          const cs: number[] = [];
          for (const [wx, wy, cx, cy] of pairs) {
            const a = pts[wy][wx], c = pts[cy][cx];
            if (!a || !c) continue;
            const pa = mean5(img, a.x, a.y), pc = mean5(img, c.x, c.y);
            const ct = contrast(luminance(pa), luminance(pc));
            cs.push(ct);
            if (ct < 1.5 && ground) (diag[`${st.key}|${name}|paires`] ??= []).push({ seed, walk: [wx, wy], cliff: [cx, cy], ct: r2(ct), rgbWalk: pa.map(Math.round), rgbCliff: pc.map(Math.round) });
          }
          const k = `${st.key}|${ground ? 'sol seul' : 'scène complète'}|${name}`;
          (all[k] ??= []).push(...cs);
          // COL-1 : pixels des tuiles sèches (libres), 5×5 au centre, teinte dans 160°–260° avec saturation
          let dry = 0, inWater = 0;
          if (ground) for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
            if ((kind(x, y) & 3) === 2 || kind(x, y) & 4) continue;
            // une tuile sèche voisine d'un fluide reçoit la lisière de l'eau (hors périmètre) : exclue
            let nearFluid = false;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((kind(x + dx, y + dy) & 3) === 2) nearFluid = true;
            if (nearFluid) continue;
            const p = pts[y][x]; if (!p) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
              const px = pixel(img, Math.round(p.x) + dx, Math.round(p.y) + dy);
              if (Math.abs(px[0] - 13) <= 2 && Math.abs(px[1] - 18) <= 2 && Math.abs(px[2] - 26) <= 2) continue; // fond de la scène (clearColor)
              dry++;
              const h = hue(px), sat = Math.max(...px) - Math.min(...px);
              if (h >= 160 && h <= 260 && sat > 6) { inWater++; const dk = `${st.key}|${name}|eau`; if ((diag[dk] ??= []).length < 400) diag[dk].push({ seed, tile: [x, y], px }); }
            }
          }
          if (ground) { const ck = `${st.key}|${name}`; col[ck] = { dry: (col[ck]?.dry ?? 0) + dry, inWater: (col[ck]?.inWater ?? 0) + inWater }; }
          rows.push({ seed, state: st.key, groundOnly: ground, view: name, pairs: cs.length, median: r2(quant(cs, 0.5)), p10: r2(quant(cs, 0.1)), min: r2(quant(cs, 0)), atLeast15: r2(cs.filter(c => c >= 1.5).length / Math.max(1, cs.length) * 100), colDry: dry, colInWater: inWater });
        }
      }
      await b.evalJs('__herocraft.groundOnly(false)');
    }
    console.log(`${seed} : ${pairs.length} paires praticable / falaise`);
  }
  const L = ['| état | pièces | vue | paires | médiane | 10ᵉ centile | minimum | paires ≥ 1,5 |', '|---|---|---|---:|---:|---:|---:|---:|'];
  for (const [k, cs] of Object.entries(all)) {
    const [st, g, v] = k.split('|');
    L.push(`| ${st} | ${g} | ${v} | ${cs.length} | ${r2(quant(cs, 0.5))} | ${r2(quant(cs, 0.1))} | ${r2(quant(cs, 0))} | ${r2(cs.filter(c => c >= 1.5).length / Math.max(1, cs.length) * 100)} % |`);
  }
  L.push('', '| état | vue | pixels de sol sec (sol seul, hors lisière de l\'eau) | dans la gamme de l\'eau |', '|---|---|---:|---:|');
  for (const [k, c] of Object.entries(col)) { const [st, v] = k.split('|'); L.push(`| ${st} | ${v} | ${c.dry} | ${c.inWater} (${r2(c.inWater / Math.max(1, c.dry) * 100)} %) |`); }
  write('lis/lis.json', JSON.stringify({ seeds, rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  writeFileSync(join(tmpdir(), 'a2-sol-lis-diag.json'), JSON.stringify(diag, null, 1));
  write('lis/lis.md', L.join('\n') + '\n');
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
        const cam = await b.evalJs<{ drawCalls: number }>('__herocraft.camera()');
        row[`drawCalls_${name}`] = cam.drawCalls;
      }
      row.shading = await b.evalJs('__herocraft.shading()');
      rows.push(row);
    }
    console.log(`${seed} : mesuré`);
  }
  write('budget/budget.json', JSON.stringify({ rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  const L = ['| état | draw calls, vue de jeu | draw calls, vue entière | textures du terrain | textures du kit | mémoire des cartes + palette | bascule jusqu\'à la scène prête (ms, moyenne ; min–max) | palette par tuile (ms) |', '|---|---:|---:|---|---|---:|---:|---:|'];
  for (const st of STATES) {
    const rs = rows.filter(r => r.state === st.key) as any[];
    const mm = (k: string) => `${Math.min(...rs.map(r => r[k]))}–${Math.max(...rs.map(r => r[k]))}`;
    const mats = rs[0].shading.materials as { name: string; textures: string[] }[];
    const t = (n: string) => { const x = mats.find(mm2 => mm2.name === n); return x ? `${x.textures.length} (${x.textures.join(', ')})` : '–'; };
    const avg = (f: (r: any) => number) => Math.round(rs.reduce((a, r) => a + f(r), 0) / rs.length);
    L.push(`| ${st.label} | ${mm('drawCalls_jeu')} | ${mm('drawCalls_entiere')} | ${t('terrain_mat')} | ${t('kit_atlas')} | ${((rs[0].shading.boardTextureBytes + (st.mode.startsWith('toon-sol') ? rs[0].shading.groundTextureBytes : 0)) / 1024).toFixed(1)} Kio | ${avg(r => r.switchMs)} ; ${mm('switchMs')} | ${st.mode.startsWith('toon-sol') ? r2(rs.reduce((a, r) => a + r.shading.groundTilesMs, 0) / rs.length) : '–'} |`);
  }
  write('budget/budget.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
}

async function main() {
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
