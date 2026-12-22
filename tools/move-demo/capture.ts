/**
 * MAQUETTE mouvement — planches de 12 vignettes et essai du clic : lance Vite (tools/move-demo) et Chromium headless
 * (protocole de débogage, aucune dépendance). Inspiré de tools/camera-demo/capture.ts.
 *
 * Usage (racine du dépôt) : npx vite-node tools/move-demo/capture.ts [--chrome <chemin>] [--out <dossier>] [--seed s1]
 *   [--speeds 4,9.1] [--scenes ligne,virage,montee,eau] [--zoom proche] [--anim Running_B] [--sans-clic]
 * MOVE_PORT (variable d'environnement) : port de Vite, défaut 5178 ; le port de débogage de Chromium en dérive.
 * Sortie (défaut tools/probes/reports/explo-mouvement) :
 *   planche-<scène>-v<vitesse>.jpg  12 vignettes à intervalles réguliers, recadrées autour du héros (640×360 → 480×270)
 *   direct-clic.jpg                 mode direct : clic au centre de l'écran, le héros a-t-il bougé ?
 *   capture.json                    légendes, glissement des pieds mesuré sur les os, essai du clic
 * Code de sortie 0 seulement si tout a réussi.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = resolve(arg('--out') ?? join(repo, 'tools/probes/reports/explo-mouvement'));
const SEED = arg('--seed') ?? 's1';
const SPEEDS = (arg('--speeds') ?? '4,9.1').split(',');
const SCENES = (arg('--scenes') ?? 'ligne,virage,montee,eau').split(',');
const ZOOM = arg('--zoom') ?? 'proche';
/** Allure imposée (paramètre `anim` de la page) ; absent = choix automatique. */
const ANIM = arg('--anim');
const SKIP_CLICK = process.argv.includes('--sans-clic');
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'move-demo-'));
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.MOVE_PORT ?? 5178), DBG = PORT + 4160;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(repo, 'tools/move-demo/vite.config.ts')], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, MOVE_PORT: String(PORT) } });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'move-chrome-'))}`,
  '--window-size=1920,1080', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--allow-file-access-from-files', 'about:blank'
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* fini */ } try { vite.kill(); } catch { /* fini */ } };
process.on('exit', cleanup);

let failures = 0;
try {
  await waitHttp(`http://localhost:${PORT}/`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  ws.onmessage = ev => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
    return r.result?.result?.value;
  };
  const viewport = (width: number, height: number) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shoot = async (file: string, quality = 80, clip?: { x: number; y: number; width: number; height: number; scale: number }) => {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality, ...(clip ? { clip } : {}) });
    writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  };
  const open = async (params: string) => {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?aide=0&${params}` });
    for (let i = 0; i < 900; i++) {
      await sleep(200);
      const v = await evalJs('JSON.stringify(window.__move ? { ready: !!window.__move.ready, error: window.__move.error ?? null, duration: window.__move.duration } : null)');
      const o = JSON.parse(v ?? 'null');
      if (o?.error) throw new Error(o.error);
      if (o?.ready) return o as { duration: number };
    }
    throw new Error('page non prête : ' + params);
  };

  const report: Record<string, any> = { seed: SEED, zoom: ZOOM, jobs: {} };
  // 1. essai du mode direct : clic au centre, le héros doit partir
  if (!SKIP_CLICK) try {
    await viewport(1920, 1080);
    await open(`seed=${SEED}`);
    await sleep(1500);
    const s0 = await evalJs('window.__move.state()');
    const click = async (x: number, y: number) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    await click(1300, 700);
    const during: any[] = [];
    for (let i = 0; i < 6; i++) { await sleep(500); during.push(await evalJs('window.__move.state()')); }
    await shoot(join(out, 'direct-clic.jpg'), 82);
    const moved = during.some(s => Math.hypot(s.x - s0.x, s.y - s0.y) > 0.5);
    report.jobs.directClic = { start: s0, during, moved };
    console.log('direct-clic', moved ? 'le héros bouge' : 'ÉCHEC : le héros ne bouge pas');
    if (!moved) failures++;
  } catch (e) { failures++; console.error('direct-clic ÉCHEC', e); report.jobs.directClic = { error: String(e) }; }

  // 2. planches
  for (const sc of SCENES) for (const v of SPEEDS) {
    const name = `planche-${sc}-v${v}${ANIM ? '-' + ANIM : ''}`;
    try {
      await viewport(1920, 1080);
      const params = `seed=${SEED}&scene=${sc}&v=${v}&zoom=${ZOOM}${ANIM ? '&anim=' + ANIM : ''}`;
      const page = await open(params);
      await sleep(500);
      const shots: any[] = [];
      for (let k = 0; k < 12; k++) {
        const t = (k * page.duration) / 11;
        const info = await evalJs(`window.__move.seek(${t})`);
        const file = join(tmp, `${name}-${k}.jpg`);
        const cx = Math.max(0, Math.min(1920 - 640, info.screen.x - 320)), cy = Math.max(0, Math.min(1080 - 360, info.screen.y - 200));
        await shoot(file, 85, { x: cx, y: cy, width: 640, height: 360, scale: 0.75 });
        shots.push({ ...info, file });
      }
      const feet = await evalJs('window.__move.footStats()');
      const top = (w: Record<string, number>) => Object.entries(w).filter(([, x]) => x > 0.05).map(([n, x]) => `${n.replace('Walking_', 'W').replace('Running_', 'R')} ${Math.round(x * 100)}`).join('+');
      const cap = (s: any) => `t=${s.t.toFixed(2)} v=${s.v.toFixed(2)} sol ${s.fGround.toFixed(2)} rel ${s.fRelief.toFixed(2)} vir ${s.fTurn.toFixed(2)} ${s.kind} · ${top(s.weights)}`;
      const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#eee;font:15px monospace}
h1{font-size:16px;margin:6px 8px;white-space:nowrap;overflow:hidden}.g{display:grid;grid-template-columns:repeat(4,480px);gap:0}figure{margin:0}img{width:480px;height:270px;display:block}
figcaption{height:22px;padding:2px 4px;white-space:nowrap;overflow:hidden;font-size:12px}</style>
<h1>${name} — ${params} — durée ${page.duration.toFixed(2)} s — glissement du pied d'appui : médiane ${feet.slideMedian.toFixed(2)} t/s (héros ${feet.heroSpeedMedian.toFixed(2)} t/s)</h1><div class="g">${shots.map(s => `<figure><img src="${pathToFileURL(s.file).href}"><figcaption>${cap(s)}</figcaption></figure>`).join('')}</div>`;
      const htmlFile = join(tmp, `${name}.html`);
      writeFileSync(htmlFile, html);
      await viewport(1920, 34 + 3 * (270 + 26));
      await send('Page.navigate', { url: pathToFileURL(htmlFile).href });
      await sleep(800);
      await shoot(join(out, `${name}.jpg`), 82);
      report.jobs[name] = { params, duration: page.duration, feet, shots: shots.map(({ file, ...s }) => s) };
      console.log(name, 'ok', JSON.stringify(feet));
    } catch (e) {
      failures++;
      console.error(name, 'ÉCHEC', e);
      report.jobs[name] = { error: String(e) };
    }
  }
  writeFileSync(join(out, ANIM ? `capture-${ANIM}.json` : 'capture.json'), JSON.stringify(report, null, 1) + '\n');
  ws.close();
} catch (e) {
  failures++;
  console.error(e);
} finally {
  cleanup();
  process.exit(failures ? 1 : 0);
}
