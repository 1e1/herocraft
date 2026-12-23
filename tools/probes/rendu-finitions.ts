/**
 * Sondes des finitions du rendu par défaut (rapport : tools/probes/reports/rendu-finitions/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/rendu-finitions.ts <commande> [--chrome <chemin>] [--seeds s24,s19,s1]
 *   ecart      sans navigateur, 30 graines : écart entre la limite praticable / falaise dessinée (miroir TypeScript du
 *              shader) et les tuiles réelles, par motif de limite ; largeur des chemins → ecart/
 *   essai      mise au point : vues de jeu, entière et gros plans du rendu par défaut, JPEG dans $TMPDIR
 *   limites    planche des motifs de limite (aucun, hachures, péninsules, grain, retenu) sur les mêmes cadrages
 *   heros      planche des trois tailles du héros (2,5 ; 2,2 ; 2,0) à côté d'un arbre, d'une porte d'enceinte, d'une tente
 *   maquette   avant (dépôt à HEAD, copie dans $TMPDIR, `toon=toon-eau`) contre après (défaut, sans paramètre), 3 graines
 *              × vue de jeu, vue entière ; gros plans limite de biome, chemin, falaise, rive
 *   budget     draw calls, textures par matériau, triangles, programmes, durées de construction, 6 graines
 *   final      captures du rendu par défaut (sans paramètre de rendu), 3 graines × 2 vues, gros plans d'une enceinte en
 *              pente (module de mur de 2 tuiles) et d'une pièce lumineuse (allumée / lumière coupée)
 *   retouches  avant (HEAD) / après des retouches : ombres des pièces fines, feu de camp, falaise, chemins du cratère
 *   `--sortie <dossier>` : dossier sous tools/probes/reports (défaut rendu-finitions)
 * Jeu réel (`index.html`), relief par défaut (continu), `fige=1`, 1920×1080, interface masquée.
 * RF_PORT : port de Vite (défaut 5262 ; celui de débogage de Chromium en dérive).
 */
import { execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, composeJpeg, openGame, setView, sleep, startChrome, startVite, type Browser } from './a1-shaders-cdp';
import { MapGenerator } from '../../src/core/generator/map-generator';
import type { GeneratedMap } from '../../src/core/types';
import { RESERVED } from '../../src/core/navigation/nav-skeleton';
import { GROUND_KIND, SOL_LOOK, buildTilePalette, drawnGroundKind, pathAxes, pathAxisDistance } from '../../src/renderer/board/ground-sol';
import { HERO_DISPLAY_HEIGHT } from '../../src/core/movement/gait';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = join(repo, 'tools/probes/reports', arg('--sortie') ?? 'rendu-finitions');
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.RF_PORT ?? 5262);
const cmd = process.argv[2];
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const quant = (a: number[], q: number) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; };
type View = 'suivi' | 'reperage';
const VIEWS: [View, string][] = [['suivi', 'jeu'], ['reperage', 'entiere']];
const EDGE_MODES = [
  { mode: 0, label: 'aucun (maquette validée)' },
  { mode: 1, label: 'frange hachurée' },
  { mode: 2, label: 'péninsules et enclaves' },
  { mode: 3, label: 'grain' },
  { mode: 4, label: 'péninsules + grain (retenu)' }
];

// ---------------------------------------------------------------------------------------------------------
// Choix des gros plans (cœur, sans navigateur)

const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

function closeUps(seed: string): { name: string; x: number; y: number }[] {
  const map = MapGenerator.generate({ seed });
  const W = map.width, H = map.height;
  const T = (x: number, y: number) => map.tiles[y]?.[x];
  const dry = (x: number, y: number) => { const t = T(x, y); return !!t && !t.isWater && t.fluid === 'NONE'; };
  const nearFluid = (x: number, y: number, r: number) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const t = T(x + dx, y + dy); if (t && (t.isWater || t.fluid !== 'NONE')) return true; } return false; };
  const out: { name: string; x: number; y: number }[] = [];
  const pal = buildTilePalette(map, 'organique');
  const col = (x: number, y: number) => { const o = 4 * (y * W + x); return [pal[o], pal[o + 1], pal[o + 2]]; };
  // limite de biome : tuile praticable dont la couleur diffère le plus de ses voisines praticables, loin de l'eau et des bords
  let best = { s: -1, x: 0, y: 0 };
  for (let y = 4; y < H - 4; y++) for (let x = 6; x < W - 6; x++) {
    const t = T(x, y)!;
    if (!dry(x, y) || t.isCliff || nearFluid(x, y, 2) || map.reserved[y][x] & RESERVED.PATH) continue;
    let s = 0;
    for (const [dx, dy] of N8) { const u = T(x + dx, y + dy); if (!u || !dry(x + dx, y + dy) || u.isCliff) continue; const a = col(x, y), b = col(x + dx, y + dy); s = Math.max(s, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    if (s > best.s) best = { s, x, y };
  }
  out.push({ name: 'limite-de-biome', x: best.x, y: best.y });
  // chemin : tuile du squelette la plus proche du milieu du plus long chemin, hors spawn
  const axes = pathAxes(map).sort((a, b) => b.length - a.length);
  if (axes.length) { const p = axes[0][Math.floor(axes[0].length * 0.6)]; out.push({ name: 'chemin', x: Math.round(p.x), y: Math.round(p.y) }); }
  // falaise : tuile de falaise qui a le plus de voisines de falaise
  let cb = { s: -1, x: 0, y: 0 };
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
    if (!T(x, y)!.isCliff) continue;
    let s = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (T(x + dx, y + dy)?.isCliff) s++;
    if (s > cb.s) cb = { s, x, y };
  }
  if (cb.s > 0) out.push({ name: 'falaise', x: cb.x, y: cb.y });
  // rive : rive sud du plus grand lac (face à la caméra)
  const big = [...map.hydrology.bodies].filter(b => b.kind === 'lake').sort((a, b) => b.tiles - a.tiles)[0];
  if (big) {
    let sx = 0, sy = 0, n = 0, maxY = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.tiles[y][x].waterBodyId === big.id) { sx += x; sy += y; n++; maxY = Math.max(maxY, y); }
    out.push({ name: 'rive', x: Math.round(sx / n), y: Math.round((sy / n + maxY) / 2) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Écart du dessin aux tuiles (sans navigateur)

/**
 * Pour chaque motif : sur 8×8 points par tuile, nature dessinée (miroir du shader, `drawnGroundKind`) contre nature
 * de la tuile réelle. Écart d'un point dessiné en falaise hors d'une tuile de falaise = distance au carré de la tuile
 * de falaise la plus proche (et symétriquement pour le praticable dessiné sur une falaise).
 */
function ecart(): void {
  const seeds = (arg('--seeds') ?? Array.from({ length: 30 }, (_, i) => `s${i}`).join(',')).split(',');
  const N = 8;
  const L: string[] = [`# Écart entre le dessin et les tuiles réelles, ${seeds.length} graines (${seeds[0]}…${seeds[seeds.length - 1]}), relief continu`, ''];
  L.push('Points de 8×8 par tuile ; écart = distance (tuiles) du point dessiné au carré de la tuile la plus proche de la nature dessinée.', '');
  L.push('| motif | points dessinés en falaise hors falaise | écart max | p99 | points praticables dessinés sur une falaise | écart max | p99 |', '|---|---:|---:|---:|---:|---:|---:|');
  const widths: number[] = [];
  for (const em of EDGE_MODES) {
    const fc: number[] = [], fw: number[] = [];
    for (const seed of seeds) {
      const map = MapGenerator.generate({ seed });
      const W = map.width, H = map.height;
      const pal = buildTilePalette(map, 'organique', undefined, false, em.mode === 4 ? pathAxisDistance(map, pathAxes(map)) : undefined);
      const kindAt = (x: number, y: number) => pal[4 * (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) + 3] & 3;
      const distToKind = (gx: number, gy: number, k: number) => {
        let d = Infinity;
        for (let y = Math.floor(gy) - 2; y <= Math.floor(gy) + 3; y++) for (let x = Math.floor(gx) - 2; x <= Math.floor(gx) + 3; x++) {
          if (x < 0 || y < 0 || x >= W || y >= H || kindAt(x, y) !== k) continue;
          const dx = Math.max(0, Math.abs(gx - x) - 0.5), dy = Math.max(0, Math.abs(gy - y) - 0.5);
          d = Math.min(d, Math.hypot(dx, dy));
        }
        return d;
      };
      const look = { ...SOL_LOOK, edgeMode: em.mode };
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        // seulement autour d'une limite praticable / falaise
        let touch = false;
        for (let dy = -2; dy <= 2 && !touch; dy++) for (let dx = -2; dx <= 2; dx++) if (kindAt(x + dx, y + dy) !== kindAt(x, y)) { touch = true; break; }
        if (!touch) continue;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const gx = x - 0.5 + (i + 0.5) / N, gy = y - 0.5 + (j + 0.5) / N;
          const k = drawnGroundKind(pal, W, H, gx, gy, look);
          if (k === null) continue;
          const real = kindAt(Math.round(gx), Math.round(gy));
          if (k === real) continue;
          if (k === GROUND_KIND.CLIFF) fc.push(distToKind(gx, gy, GROUND_KIND.CLIFF));
          else if (k === GROUND_KIND.WALKABLE && real === GROUND_KIND.CLIFF) fw.push(distToKind(gx, gy, GROUND_KIND.WALKABLE));
        }
      }
      if (em.mode === 4 && seed === seeds[0]) {
        const d = pathAxisDistance(map, pathAxes(map));
        for (let i = 0; i < d.length; i++) if (d[i] < 0.76) widths.push(d[i]);
      }
    }
    L.push(`| ${em.mode} ${em.label} | ${fc.length} | ${r3(quant(fc, 1))} | ${r3(quant(fc, 0.99))} | ${fw.length} | ${r3(quant(fw, 1))} | ${r3(quant(fw, 0.99))} |`);
    console.log(L[L.length - 1]);
  }
  L.push('', `- Tuiles dont le centre est à moins de ${SOL_LOOK.pathHalfWidth} tuile de l'axe d'un chemin (${seeds[0]}) : ${widths.length}.`);
  write('ecart/ecart.md', L.join('\n') + '\n');
}

// ---------------------------------------------------------------------------------------------------------
// Captures

async function closeUpShot(b: Browser, c: { x: number; y: number }, radius: number): Promise<Uint8Array> {
  await b.evalJs(`__herocraft.closeUp(${c.x}, ${c.y}, ${radius})`); await sleep(900);
  return (await b.shoot()).png;
}

async function essai(b: Browser, base: string) {
  const dir = mkdtempSync(join(tmpdir(), 'rf-essai-'));
  for (const seed of (arg('--seeds') ?? 's24').split(',')) {
    await openGame(b, base, `seed=${seed}&fige=1${arg('--toon') ? `&toon=${arg('--toon')}` : ''}`);
    if (arg('--sol')) { await b.evalJs(`__herocraft.setSol(${arg('--sol')})`); await sleep(500); }
    if (arg('--js')) { await b.evalJs(arg('--js')!); await sleep(500); }
    for (const [v, name] of VIEWS) { await setView(b, v); writeFileSync(join(dir, `${seed}-${name}.jpg`), await b.shootJpeg(80)); }
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
    for (const c of closeUps(seed)) { await closeUpShot(b, c, radius); writeFileSync(join(dir, `${seed}-${c.name}.jpg`), await b.shootJpeg(80)); }
    await b.evalJs('__herocraft.closeUp(0, 0, null)');
  }
  console.log(`essai : ${dir}`);
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
}

async function limites(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's24,s1').split(',');
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius;
    const cus = closeUps(seed).filter(c => c.name === 'limite-de-biome' || c.name === 'falaise');
    for (const c of cus) {
      for (const [k, rad] of [['46px', radius * 0.5], ['20px', radius * 1.15]] as const) {
        const shots: Uint8Array[] = [];
        for (const em of EDGE_MODES) { await b.evalJs(`__herocraft.setSol({ edgeMode: ${em.mode} })`); shots.push(await closeUpShot(b, c, rad)); }
        write(`limites/${seed}-${c.name}-${k}.jpg`, await composeJpeg(b, shots, EDGE_MODES.map(em => `${em.mode}. ${em.label}`), 0.7));
      }
    }
    await b.evalJs(`__herocraft.setSol({ edgeMode: ${SOL_LOOK.edgeMode} })`);
    await b.evalJs('__herocraft.closeUp(0, 0, null)');
    console.log(`${seed} : limites écrites`, JSON.stringify(cus));
  }
}

/** Pose où un arbre, une porte d'enceinte (poteau de porte) et une tente sont proches : ancre libre du héros à côté. */
function heroSpot(map: GeneratedMap): { x: number; y: number; cx: number; cy: number } | null {
  const P = map.placements;
  const tents = P.filter(p => p.pieceId.startsWith('gen.tent'));
  const gates = P.filter(p => p.pieceId.startsWith('gen.gatepost'));
  const trees = P.filter(p => /tree/.test(p.pieceId));
  let best: { s: number; x: number; y: number } | null = null;
  for (const t of tents) for (const g of gates) {
    const d1 = Math.hypot(t.x - g.x, t.y - g.y);
    const tr = trees.reduce((a, c) => Math.min(a, Math.hypot(c.x - t.x, c.y - t.y) + Math.hypot(c.x - g.x, c.y - g.y)), Infinity);
    const s = d1 + tr * 0.5;
    if (!best || s < best.s) best = { s, x: (t.x + g.x) / 2, y: (t.y + g.y) / 2 };
  }
  if (!best) return null;
  // ancre 2×2 libre la plus proche du milieu
  let a: { x: number; y: number; d: number } | null = null;
  for (let y = 0; y < map.height - 1; y++) for (let x = 0; x < map.width - 1; x++) {
    if (map.tiles[y][x].clearance < 2) continue;
    const d = Math.hypot(x + 0.5 - best.x, y + 0.5 - best.y);
    if (!a || d < a.d) a = { x, y, d };
  }
  return a ? { x: a.x, y: a.y, cx: Math.round(best.x), cy: Math.round(best.y) } : null;
}

async function heros(b: Browser, base: string) {
  const sizes = [2.5, 2.2, 2.0];
  const done: Record<string, unknown> = {};
  for (const seed of (arg('--seeds') ?? 's24,s19,s1,s3,s7').split(',')) {
    const map = MapGenerator.generate({ seed });
    const spot = heroSpot(map);
    if (!spot) { console.log(`${seed} : ni tente ni porte`); continue; }
    await openGame(b, base, `seed=${seed}&fige=1`);
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.42;
    await b.evalJs(`__herocraft.placeHero(${spot.x}, ${spot.y})`);
    const shots: Uint8Array[] = [];
    for (const h of sizes) {
      await b.evalJs(`__herocraft.heroScale(${h})`);
      shots.push(await closeUpShot(b, { x: spot.x + 1, y: spot.y + 1 }, radius));
    }
    await b.evalJs(`__herocraft.heroScale(${HERO_DISPLAY_HEIGHT})`);
    write(`heros/${seed}-tailles.jpg`, await composeJpeg(b, shots, sizes.map(h => `${seed} · héros ${String(h).replace('.', ',')} tuiles${h === HERO_DISPLAY_HEIGHT ? ' (retenu)' : ''}`), 0.72));
    done[seed] = spot;
    console.log(`${seed} : héros écrit`, JSON.stringify(spot));
    if (Object.keys(done).length >= 2) break;
  }
  write('heros/heros.json', JSON.stringify(done, null, 1) + '\n');
}

async function shootSet(b: Browser, base: string, query: string, seed: string): Promise<Record<string, Uint8Array>> {
  const shots: Record<string, Uint8Array> = {};
  await openGame(b, base, query);
  for (const [v, name] of VIEWS) { await setView(b, v); shots[name] = (await b.shoot()).png; }
  await setView(b, 'suivi');
  const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.45;
  for (const c of closeUps(seed)) shots[`gp-${c.name}`] = await closeUpShot(b, c, radius);
  await b.evalJs('__herocraft.closeUp(0, 0, null)');
  return shots;
}

async function maquette(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's24,s19,s1').split(',');
  const head = mkdtempSync(join(tmpdir(), 'rf-head-'));
  execSync(`git archive HEAD | tar -x -C "${head}"`, { cwd: repo });
  symlinkSync(join(repo, 'node_modules'), join(head, 'node_modules'));
  const headRev = execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim();
  const headServer = await startVite(head, PORT + 1);
  const notes: Record<string, unknown> = { head: headRev };
  try {
    for (const seed of seeds) {
      const before = await shootSet(b, `http://127.0.0.1:${PORT + 1}`, `seed=${seed}&fige=1&toon=toon-eau`, seed);
      const after = await shootSet(b, base, `seed=${seed}&fige=1`, seed);
      for (const [, name] of VIEWS) {
        write(`${seed}-${name}-apres.jpg`, await composeJpeg(b, [after[name]], [`${seed} · ${name === 'jeu' ? 'vue de jeu' : 'vue entière'} · après (défaut)`], 0.8));
        write(`${seed}-${name}-avant-apres.jpg`, await composeJpeg(b, [before[name], after[name]], [`${seed} · avant (état validé, ${headRev})`, `${seed} · après (rendu par défaut)`], 0.66));
      }
      for (const k of Object.keys(after).filter(k => k.startsWith('gp-'))) {
        if (!before[k]) continue;
        write(`gros-plans/${seed}-${k.slice(3)}.jpg`, await composeJpeg(b, [before[k], after[k]], [`${seed} · ${k.slice(3)} · avant`, `${seed} · ${k.slice(3)} · après`], 0.7));
      }
      notes[seed] = { closeUps: closeUps(seed) };
      console.log(`${seed} : maquette écrite`);
    }
  } finally {
    await headServer.close();
  }
  write('maquette.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

async function budget(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s3,s7,s10,s21,s42').split(',');
  const rows: Record<string, unknown>[] = [];
  for (const seed of seeds) for (const toon of ['actuel', '']) {
    const t0 = Date.now();
    await openGame(b, base, `seed=${seed}&fige=1&mesure=1${toon ? `&toon=${toon}` : ''}`, 300);
    const readyMs = Date.now() - t0;
    const row: Record<string, unknown> = { seed, state: toon || 'defaut', readyMs };
    for (const [v, name] of VIEWS) {
      await setView(b, v, 800);
      const c = await b.evalJs<{ drawCalls: number; activeMeshes: number; activeTriangles: number }>('__herocraft.camera()');
      row[`drawCalls_${name}`] = c.drawCalls;
      row[`triangles_${name}`] = c.activeTriangles;
    }
    row.shading = await b.evalJs('__herocraft.shading()');
    rows.push(row);
    console.log(`${seed} ${toon || 'defaut'} : mesuré`);
  }
  write('budget/budget.json', JSON.stringify({ rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  const L = ['| graine | draw calls jeu : ancien → défaut | entière : ancien → défaut | triangles rendus, vue entière : ancien → défaut | textures terrain ; eau | triangles eau | programmes compilés ancien → défaut | cartes (ms) | palette + axes (ms) | eau (ms) | page prête (s) ancien → défaut |', '|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|'];
  for (const seed of seeds) {
    const a = rows.find(r => r.seed === seed && r.state === 'actuel') as any, d = rows.find(r => r.seed === seed && r.state === 'defaut') as any;
    const mats = d.shading.materials as { name: string; textures: string[] }[];
    const t = (n: string) => { const x = mats.find(m => m.name === n); return x ? `${x.textures.length}` : '–'; };
    L.push(`| ${seed} | ${a.drawCalls_jeu} → ${d.drawCalls_jeu} | ${a.drawCalls_entiere} → ${d.drawCalls_entiere} | ${a.triangles_entiere} → ${d.triangles_entiere} | ${t('terrain_mat')} ; ${t('fluid_mat')} | ${d.shading.fluid?.triangles ?? '–'} | ${a.shading.shaderCompileCount} → ${d.shading.shaderCompileCount} | ${r2(d.shading.boardMapsMs)} | ${r2(d.shading.groundTilesMs)} | ${r2(d.shading.fluid?.buildMs ?? NaN)} | ${r2(a.readyMs / 1000)} → ${r2(d.readyMs / 1000)} |`);
  }
  write('budget/budget.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
}

/** Gros plans de l'intégration : module de mur de 2 tuiles au plus fort dénivelé, pièce lumineuse (feu de camp d'abord). */
function integrationSpots(map: GeneratedMap): { name: string; x: number; y: number; note: string }[] {
  const out: { name: string; x: number; y: number; note: string }[] = [];
  const two = map.placements.filter(p => /(wall\.straight|palisade\.2|fence\.straight)/.test(p.pieceId));
  let best: { d: number; x: number; y: number; id: string } | null = null;
  for (const p of two) {
    const horiz = p.rot === 0 || p.rot === 2;
    const a = map.tiles[p.y]?.[p.x], b = horiz ? map.tiles[p.y]?.[p.x + 1] : map.tiles[p.y + 1]?.[p.x];
    if (!a || !b) continue;
    const d = Math.abs(a.elevation - b.elevation);
    if (!best || d > best.d) best = { d, x: p.x, y: p.y, id: p.pieceId };
  }
  if (best) out.push({ name: 'enceinte-en-pente', x: best.x, y: best.y, note: `${best.id}, écart d'élévation ${r3(best.d)} entre ses deux tuiles` });
  const lights = map.placements.filter(p => p.pieceId === 'gen.campfire').concat(map.placements.filter(p => /lantern/.test(p.pieceId)));
  if (lights.length) out.push({ name: 'lumiere', x: lights[0].x, y: lights[0].y, note: lights[0].pieceId });
  return out;
}

/** Captures finales du rendu par défaut (sans paramètre de rendu) et gros plans de l'intégration. */
async function final(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's24,s19,s1').split(',');
  const notes: Record<string, unknown> = {};
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1`);
    for (const [v, name] of VIEWS) { await setView(b, v); write(`${seed}-${name}.jpg`, await b.shootJpeg(72)); }
    await setView(b, 'suivi');
    const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius * 0.4;
    const spots = integrationSpots(MapGenerator.generate({ seed }));
    for (const c of spots) {
      if (c.name === 'lumiere') {
        const on = await closeUpShot(b, c, radius);
        await b.evalJs('__herocraft.setLightGain(0)');
        const off = await closeUpShot(b, c, radius);
        await b.evalJs('__herocraft.setLightGain(1)');
        write(`gros-plans/${seed}-lumiere.jpg`, await composeJpeg(b, [on, off], [`${seed} · ${c.note} · lumière du plateau`, `${seed} · même cadrage, lumière du plateau coupée`], 0.6));
      } else write(`gros-plans/${seed}-${c.name}.jpg`, await composeJpeg(b, [await closeUpShot(b, c, radius)], [`${seed} · ${c.name} · ${c.note}`], 0.7));
    }
    await b.evalJs('__herocraft.closeUp(0, 0, null)');
    notes[seed] = spots;
    console.log(`${seed} : écrit`, JSON.stringify(spots));
  }
  write('captures.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

/** Cadrages des retouches (23/12/2026) : ombres au pied des pièces fines, falaises, chemins du cratère, feu de camp. */
function retouchSpots(seed: string): { name: string; x: number; y: number; hero?: { x: number; y: number } }[] {
  const map = MapGenerator.generate({ seed });
  const out: { name: string; x: number; y: number; hero?: { x: number; y: number } }[] = [];
  const fire = map.placements.find(p => p.pieceId === 'gen.campfire');
  if (fire) {
    out.push({ name: 'ombres', x: fire.x, y: fire.y });
    // héros sur l'ancre libre la plus proche du feu (à côté, pas dessus)
    let best: { x: number; y: number; d: number } | null = null;
    for (let y = 0; y < map.height - 1; y++) for (let x = 0; x < map.width - 1; x++) {
      if (map.tiles[y][x].clearance < 2) continue;
      const d = Math.hypot(x + 1 - fire.x - 0.5, y + 1 - fire.y - 0.5);
      if (d >= 1.6 && (!best || d < best.d)) best = { x, y, d };
    }
    if (best) out.push({ name: 'feu', x: fire.x, y: fire.y, hero: { x: best.x, y: best.y } });
  }
  const cliff = closeUps(seed).find(c => c.name === 'falaise');
  if (cliff) out.push({ name: 'falaise', ...cliff });
  let cx = 0, cy = 0, n = 0;
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    const l = map.tiles[y][x].lithology;
    if (l === 'LITHO_VOLCANIC' || l === 'LITHO_METEORIC') { cx += x; cy += y; n++; }
  }
  if (n > 40) out.push({ name: 'chemins', x: Math.round(cx / n), y: Math.round(cy / n) });
  return out;
}

async function retouchShots(b: Browser, base: string, seed: string, spots: ReturnType<typeof retouchSpots>): Promise<Record<string, Uint8Array>> {
  const shots: Record<string, Uint8Array> = {};
  await openGame(b, base, `seed=${seed}&fige=1`);
  for (const [v, name] of VIEWS) { await setView(b, v); shots[name] = (await b.shoot()).png; }
  await setView(b, 'suivi');
  const radius = (await b.evalJs<{ radius: number }>('__herocraft.camera()')).radius;
  for (const c of spots) {
    if (c.hero) { await b.evalJs(`__herocraft.placeHero(${c.hero.x}, ${c.hero.y})`); await sleep(400); }
    shots[c.name] = await closeUpShot(b, c, radius * (c.name === 'chemins' ? 0.75 : c.name === 'ombres' ? 0.3 : 0.4));
  }
  await b.evalJs('__herocraft.closeUp(0, 0, null)');
  return shots;
}

/** Avant (dépôt à HEAD) / après (arbre de travail), cadrages identiques, rendu par défaut sans paramètre. */
async function retouches(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s24,s19').split(',');
  const head = mkdtempSync(join(tmpdir(), 'rf-head-'));
  execSync(`git archive HEAD | tar -x -C "${head}"`, { cwd: repo });
  symlinkSync(join(repo, 'node_modules'), join(head, 'node_modules'));
  const headRev = execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim();
  const headServer = await startVite(head, PORT + 1);
  const notes: Record<string, unknown> = { head: headRev };
  try {
    for (const seed of seeds) {
      const spots = retouchSpots(seed);
      const before = await retouchShots(b, `http://127.0.0.1:${PORT + 1}`, seed, spots);
      const after = await retouchShots(b, base, seed, spots);
      for (const [, name] of VIEWS) write(`${seed}-${name}.jpg`, await composeJpeg(b, [after[name]], [`${seed} · ${name === 'jeu' ? 'vue de jeu' : 'vue entière'} · après les retouches`], 0.75));
      for (const c of spots) write(`gros-plans/${c.name}-${seed}.jpg`, await composeJpeg(b, [before[c.name], after[c.name]], [`${seed} · ${c.name} · avant (${headRev})`, `${seed} · ${c.name} · après`], 0.6));
      notes[seed] = spots;
      console.log(`${seed} : écrit`, JSON.stringify(spots));
    }
  } finally {
    await headServer.close();
  }
  write('captures.json', JSON.stringify({ notes, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
}

async function main() {
  if (cmd === 'ecart') { ecart(); process.exit(0); }
  const server = await startVite(repo, PORT);
  const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
  const base = `http://127.0.0.1:${PORT}`;
  let code = 0;
  try {
    if (cmd === 'essai') await essai(b, base);
    else if (cmd === 'limites') await limites(b, base);
    else if (cmd === 'heros') await heros(b, base);
    else if (cmd === 'maquette') await maquette(b, base);
    else if (cmd === 'budget') await budget(b, base);
    else if (cmd === 'final') await final(b, base);
    else if (cmd === 'retouches') await retouches(b, base);
    else throw new Error(`commande inconnue : ${cmd}`);
    if (b.pageErrors.some(e => /error/i.test(e) && /shader|compile|glsl/i.test(e))) { console.error('erreurs de shader :', b.pageErrors.slice(0, 5)); code = 1; }
  } catch (e) {
    console.error(e);
    if (b.pageErrors.length) console.error('messages de la page :', b.pageErrors.filter(e => /ERROR|Error:/.test(e)).map(e => e.slice(0, 400)).slice(0, 8));
    code = 1;
  } finally {
    b.close();
    await server.close();
  }
  process.exit(code);
}

await main();
