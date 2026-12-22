/**
 * Essai du jeu réel dans Chromium sans tête (plateau 72×40, caméra de suivi) : captures 1920×1080 de la vue
 * par défaut au chargement, de la vue entière (touche V), puis de la vue par défaut après un clic de
 * déplacement ; vérifie que le clic déplace le héros (positions avant / après).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/integration-large-capture.ts [--chrome <chemin>]
 *   HC_PORT (variable d'environnement) : port de Vite, défaut 5191 ; le port de débogage de Chromium en dérive.
 * Même méthode que `tools/camera-demo/capture.ts` (protocole de débogage de Chromium, aucune dépendance).
 * Sortie : tools/probes/reports/integration-large/{defaut-chargement,vue-entiere,defaut-apres-clic}.jpg, capture.json
 * Lit l'état du jeu par `window.__herocraft` (accès en lecture seule exposé par `src/main.ts`).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = join(repo, 'tools/probes/reports/integration-large');
mkdirSync(out, { recursive: true });
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.HC_PORT ?? 5191), DBG = PORT + 4160;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 300) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'hc-chrome-'))}`,
  '--window-size=1920,1080', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank'
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* fini */ } try { vite.kill(); } catch { /* fini */ } };
process.on('exit', cleanup);

let failure = false;
try {
  await waitHttp(`http://127.0.0.1:${PORT}/`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  const pageErrors: string[] = [];
  ws.onmessage = ev => {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') pageErrors.push(m.params.args.map((a: any) => a.value ?? a.description).join(' ').slice(0, 300));
  };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression: string) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  const shoot = async (name: string) => {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(s.result.data, 'base64'));
  };
  const key = async (k: string, code: string, vk: number) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  };
  const click = async (x: number, y: number) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const state = async () => JSON.parse(await evalJs('JSON.stringify({ hero: __herocraft.hero(), moving: __herocraft.moving(), camera: __herocraft.camera(), hud: __herocraft.hud() })'));

  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  for (let i = 0; i < 600; i++) { await sleep(200); if (await evalJs('typeof window.__herocraft === "object"')) break; }
  // Kit, personnage et premières images : on laisse le temps au chargement et au lissage de se stabiliser.
  await sleep(8000);
  const report: Record<string, unknown> = {};
  const map = JSON.parse(await evalJs('JSON.stringify((({ width, height, seed }) => ({ width, height, seed }))(__herocraft.map()))'));
  report.map = map;

  const load = await state();
  await shoot('defaut-chargement');
  report.chargement = load;
  console.log('chargement', JSON.stringify(load));

  await key('v', 'KeyV', 86);
  await sleep(4000);
  const overview = await state();
  await shoot('vue-entiere');
  report.vueEntiere = overview;
  console.log('vue entière', JSON.stringify(overview));
  await key('v', 'KeyV', 86);
  await sleep(4000);
  report.retourSuivi = await state();

  // Clic de déplacement : tuile de clearance ≥ 2 à 6…14 tuiles du héros, visible à l'écran ; essais successifs si
  // le chemin est bloqué (le HUD le dit).
  const before = await state();
  const candidates: { x: number; y: number; d: number }[] = JSON.parse(await evalJs(`JSON.stringify((() => {
    const m = __herocraft.map(), h = __herocraft.hero(), out = [];
    for (let y = 0; y < m.height - 1; y++) for (let x = 0; x < m.width - 1; x++) {
      const d = Math.abs(x - h.x) + Math.abs(y - h.y);
      if (d >= 6 && d <= 14 && m.clearance[y][x] >= 2) out.push({ x, y, d: Math.abs(d - 10) + (x === h.x || y === h.y ? 0 : 0.5) });
    }
    return out.sort((a, b) => a.d - b.d);
  })())`));
  const tries: unknown[] = [];
  let moved: { target: { x: number; y: number }; screen: { x: number; y: number }; hud: string } | null = null;
  for (const c of candidates.slice(0, 40)) {
    const sp = await evalJs(`JSON.stringify(__herocraft.gridToScreen(${c.x}, ${c.y}))`);
    const screen = JSON.parse(sp ?? 'null');
    if (!screen || screen.x < 360 || screen.x > 1880 || screen.y < 120 || screen.y > 1040) continue; // hors HUD et panneau
    await click(Math.round(screen.x), Math.round(screen.y));
    await sleep(400);
    const s = await state();
    tries.push({ tile: c, screen, hud: s.hud, moving: s.moving });
    if (s.moving || (s.hero.x !== before.hero.x || s.hero.y !== before.hero.y)) { moved = { target: { x: c.x, y: c.y }, screen, hud: s.hud }; break; }
    if (tries.length >= 8) break;
  }
  for (let i = 0; i < 200; i++) { await sleep(150); if (!(await state()).moving) break; }
  await sleep(4000); // la caméra finit de glisser
  const after = await state();
  await shoot('defaut-apres-clic');
  report.clic = { avant: before.hero, apres: after.hero, cible: moved?.target ?? null, ecran: moved?.screen ?? null, hud: moved?.hud ?? null, essais: tries, deplace: !!moved && (after.hero.x !== before.hero.x || after.hero.y !== before.hero.y) };
  report.apresClic = after;
  report.erreursPage = pageErrors;
  console.log('clic', JSON.stringify(report.clic));
  writeFileSync(join(out, 'capture.json'), JSON.stringify(report, null, 1) + '\n');
  if (!(report.clic as { deplace: boolean }).deplace) failure = true;
  ws.close();
} catch (e) {
  failure = true;
  console.error(e);
} finally {
  cleanup();
  process.exit(failure ? 1 : 0);
}
