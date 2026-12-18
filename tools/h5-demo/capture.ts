/**
 * H5 — captures de la démonstration : lance Vite (tools/h5-demo) et Chromium headless, écrit les PNG et
 * metrics.json dans tools/probes/reports/h5/.
 * Usage (racine du dépôt) : npx vite-node tools/h5-demo/capture.ts [--chrome <chemin>] [--out <dossier>] [--set h5|semis|v2]
 *   --out   dossier de sortie (défaut tools/probes/reports/h5, ou tools/probes/reports/v2 pour --set v2)
 *   --set   h5 (défaut) : prises du jalon H5 ; semis : vue canonique des 6 graines + deux gros plans
 *           (forêt la plus dense de s10, salle de ruine de la première graine qui en a une) ;
 *           v2 : vue canonique des 6 graines + un gros plan par variante de gabarit (première graine, parmi
 *           les six puis s0…s79, où la salle de cette variante est complète)
 *   H5_PORT (variable d'environnement) : port de Vite, défaut 5176 ; le port de débogage de Chromium en dérive.
 *
 * Graines de la vue canonique choisies AVANT de regarder le résultat : s1, s3, s7, s10, s21, s42.
 * Gros plans : pour chaque thème, la première de ces six graines où la salle est « complète » (à défaut,
 * « réduite »), choisie par le générateur lui-même, pas à l'œil.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MapGenerator } from '../../src/core/generator/map-generator';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const SET = arg('--set') ?? 'h5';
const out = resolve(arg('--out') ?? join(repo, SET === 'v2' ? 'tools/probes/reports/v2' : 'tools/probes/reports/h5'));
mkdirSync(out, { recursive: true });
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.H5_PORT ?? 5176), DBG = PORT + 4160, W = 1600, H = 900;

const SEEDS = ['s1', 's3', 's7', 's10', 's21', 's42'];
const THEMES = ['camp', 'ruin', 'sanctuary', 'village', 'outpost', 'wild'];
const shots: [string, string][] = SEEDS.map(s => [`canon-${s}`, `seed=${s}`]);
const maps = SEEDS.map(seed => MapGenerator.generate({ seed }));
if (SET === 'v2') {
  const VARIANTS = ['camp.fort', 'camp.open', 'ruin.court', 'ruin.colonnade', 'sanctuary.closed', 'sanctuary.circle', 'village.square', 'village.hamlet', 'outpost', 'wild'];
  const pool = [...SEEDS, ...Array.from({ length: 80 }, (_, i) => `s${i}`).filter(s => !SEEDS.includes(s))];
  const cache = new Map(SEEDS.map((s, i) => [s, maps[i]]));
  for (const v of VARIANTS) {
    for (const seed of pool) {
      const m = cache.get(seed) ?? MapGenerator.generate({ seed });
      cache.set(seed, m);
      const r = m.architecture!.rooms.find(x => x.variant === v && x.level === 'full');
      if (!r) continue;
      shots.push([`close-${v.replace('.', '-')}-${seed}`, `seed=${seed}&view=room&room=${r.id}`]);
      break;
    }
  }
} else if (SET === 'semis') {
  shots.push(['close-forest-s10', 'seed=s10&view=forest&radius=14']);
  const i = maps.findIndex(m => m.architecture!.rooms.some(r => r.theme === 'ruin' && r.level === 'full'));
  if (i >= 0) shots.push([`close-ruin-${SEEDS[i]}`, `seed=${SEEDS[i]}&view=ruin`]);
} else {
  // Comparaison : mêmes cartes sans architecture (draw calls et triangles du reste de la scène).
  shots.push(['canon-s1-nu', 'seed=s1&architecture=0'], ['canon-s10-nu', 'seed=s10&architecture=0']);
  for (const theme of THEMES) {
    for (const level of ['full', 'reduced']) {
      const i = maps.findIndex(m => m.architecture!.rooms.some(r => r.theme === theme && r.level === level));
      if (i < 0) continue;
      shots.push([`close-${theme}-${SEEDS[i]}-${level}`, `seed=${SEEDS[i]}&view=${theme}`]);
      break;
    }
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(repo, 'tools/h5-demo/vite.config.ts')], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, H5_PORT: String(PORT) } });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'h5-chrome-'))}`,
  `--window-size=${W},${H}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank'
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* fini */ } try { vite.kill(); } catch { /* fini */ } };
process.on('exit', cleanup);

try {
  await waitHttp(`http://localhost:${PORT}/`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const page = targets.find(t => t.type === 'page')!;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  ws.onmessage = ev => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const metrics: Record<string, unknown> = { viewport: `${W}x${H}`, seeds: SEEDS, shots: {} };
  for (const [name, params] of shots) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?hud=0&${params}` });
    let res: any = null;
    for (let i = 0; i < 400 && !res; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__h5 || null)', returnByValue: true });
      const v = JSON.parse(r.result?.result?.value ?? 'null');
      if (v?.done) res = v;
    }
    await sleep(800);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
    (metrics.shots as Record<string, unknown>)[name] = res;
    console.log(name, res?.error ?? JSON.stringify({ dc: res?.drawCalls, tris: res?.activeTriangles, poses: res?.poses, src: res?.sourceMeshes }));
  }
  writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  ws.close();
} finally {
  cleanup();
  process.exit(0);
}
