/**
 * Outils communs des sondes a1-shaders : serveur Vite en ligne (aucun fichier de configuration ajouté) et
 * Chromium sans tête piloté par son protocole de débogage (même méthode que `integration-large-capture.ts`,
 * aucune dépendance). Rendu logiciel (SwiftShader) : images exactes et rejouables, images par seconde sans valeur.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { decodePng, type Image } from './png';

export const DEFAULT_CHROME = '/Applications/Chromium.app/Contents/MacOS/Chromium';
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function waitHttp(url: string, tries = 300): Promise<Response> {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('délai dépassé : ' + url);
}

/** Pages HTML servies en plus de l'application (chemin → script de module). */
export type ExtraPages = Record<string, string>;

/** Serveur Vite sur `root` (racine d'un dépôt herocraft : `index.html`, `src/`, `public/`). */
export async function startVite(root: string, port: number, pages: ExtraPages = {}): Promise<ViteDevServer> {
  const nm = realpathSync(join(root, 'node_modules'));
  const cacheDir = join(tmpdir(), `a1-shaders-vite-${port}`);
  const server = await createServer({
    configFile: false,
    root,
    publicDir: join(root, 'public'),
    cacheDir,
    logLevel: 'error',
    // Babylon charge ses shaders par import dynamique : tout pré-empaqueter évite un rechargement en cours d'essai
    optimizeDeps: { entries: [join(root, 'index.html'), join(root, 'tools/probes/a1-shaders-derisk-page.ts')].filter(f => existsSync(f)) },
    server: { port, strictPort: true, host: '127.0.0.1', fs: { allow: [root, nm, cacheDir, realpathSync(tmpdir())] } },
    plugins: [{
      name: 'a1-shaders-pages',
      configureServer(s) {
        s.middlewares.use(async (req, res, next) => {
          const path = req.url?.split('?')[0] ?? '';
          const script = pages[path];
          if (!script) return next();
          const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>sonde a1-shaders</title>
<style>html,body{margin:0;height:100%;background:#0d1219;overflow:hidden}canvas{width:100%;height:100%;display:block}</style></head>
<body><canvas id="renderCanvas"></canvas><script type="module" src="${script}"></script></body></html>`;
          res.setHeader('Content-Type', 'text/html');
          res.end(await s.transformIndexHtml(req.url!, html));
        });
      }
    }]
  });
  await server.listen();
  return server;
}

export interface Browser {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  evalJs<T = unknown>(expression: string): Promise<T>;
  navigate(url: string): Promise<void>;
  /** Capture PNG de la fenêtre, décodée, et ses octets bruts. */
  shoot(): Promise<{ png: Uint8Array; img: Image }>;
  shootJpeg(quality?: number): Promise<Uint8Array>;
  key(k: string, code: string, vk: number): Promise<void>;
  pageErrors: string[];
  close(): void;
}

export async function startChrome(chromePath: string, debugPort: number, width: number, height: number): Promise<Browser> {
  const chrome: ChildProcess = spawn(chromePath, [
    '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'a1-shaders-chrome-'))}`,
    `--window-size=${width},${height}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run',
    '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'
  ], { stdio: 'ignore' });
  const targets = await (await waitHttp(`http://127.0.0.1:${debugPort}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  const pageErrors: string[] = [];
  ws.onmessage = ev => {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 600));
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) pageErrors.push(`[${m.params.type}] ` + m.params.args.map((a: any) => a.value ?? a.description).join(' ').slice(0, 600));
  };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const evalJs = async <T>(expression: string): Promise<T> => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
    return r.result?.result?.value as T;
  };
  return {
    send, evalJs, pageErrors,
    navigate: async (url: string) => { await send('Page.navigate', { url }); },
    shoot: async () => { const s = await send('Page.captureScreenshot', { format: 'png' }); const png = new Uint8Array(Buffer.from(s.result.data, 'base64')); return { png, img: decodePng(png) }; },
    shootJpeg: async (quality = 90) => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality }); return new Uint8Array(Buffer.from(s.result.data, 'base64')); },
    key: async (k, code, vk) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
    },
    close: () => { try { ws.close(); } catch { /* fini */ } try { chrome.kill(); } catch { /* fini */ } }
  };
}

/** CSS qui masque l'interface HTML du jeu (panneau, HUD, consignes) : captures du seul canvas. */
export const HIDE_UI_JS = `(() => { const s = document.createElement('style'); s.textContent = '.lil-gui, #hud-overlay, #instructions { display: none !important; }'; document.head.appendChild(s); return true; })()`;

/** État de préparation exposé par le jeu (`__herocraft.shading().ready`). */
type Ready = { scene: boolean; kit: boolean; hero: boolean; boardTextures: boolean };

/**
 * Jeu réel (`index.html`) : attend `__herocraft`, puis le kit, le personnage, les cartes et une scène prête,
 * masque l'interface HTML et laisse rendre encore `settleMs`.
 */
export async function openGame(b: Browser, base: string, query: string, settleMs = 1500): Promise<void> {
  await b.navigate(`${base}/?${query}`);
  for (let i = 0; i < 600; i++) { await sleep(200); if (await b.evalJs('typeof window.__herocraft === "object"')) break; }
  await waitReady(b);
  await b.evalJs(HIDE_UI_JS);
  await sleep(settleMs);
}

export async function waitReady(b: Browser): Promise<void> {
  for (let i = 0; i < 600; i++) {
    await sleep(200);
    const r = await b.evalJs<Ready | null>('window.__herocraft.shading ? __herocraft.shading().ready : null');
    if (!r || (r.scene && r.kit && r.hero && r.boardTextures)) return;
  }
  throw new Error('jeu jamais prêt');
}

/** Vue de jeu (`suivi`) ou vue entière (`reperage`) par la touche V, comme un joueur. */
export async function setView(b: Browser, view: 'suivi' | 'reperage', settleMs = 1200): Promise<void> {
  const cur = await b.evalJs<string>('__herocraft.camera().view');
  if (cur !== view) await b.key('v', 'KeyV', 86);
  await sleep(settleMs);
  const now = await b.evalJs<string>('__herocraft.camera().view');
  if (now !== view) throw new Error(`vue ${now} au lieu de ${view}`);
}

/** Assemble des PNG côte à côte (même hauteur) en JPEG, dans la page (canvas) ; renvoie les octets. */
export async function composeJpeg(b: Browser, pngs: Uint8Array[], labels: string[], quality = 0.88): Promise<Uint8Array> {
  const data = JSON.stringify(pngs.map(p => Buffer.from(p).toString('base64')));
  const url = await b.evalJs<string>(`(async () => {
    const srcs = ${data}; const labels = ${JSON.stringify(labels)};
    const imgs = await Promise.all(srcs.map(s => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = 'data:image/png;base64,' + s; })));
    const w = imgs.reduce((a, i) => a + i.width, 0), h = Math.max(...imgs.map(i => i.height));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    let x = 0;
    imgs.forEach((im, k) => {
      g.drawImage(im, x, 0);
      g.font = 'bold 34px sans-serif'; g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x + 16, 16, g.measureText(labels[k]).width + 24, 50);
      g.fillStyle = '#fff'; g.fillText(labels[k], x + 28, 54);
      if (k > 0) { g.fillStyle = '#fff'; g.fillRect(x - 2, 0, 4, h); }
      x += im.width;
    });
    return c.toDataURL('image/jpeg', ${quality});
  })()`);
  return new Uint8Array(Buffer.from(url.split(',')[1], 'base64'));
}

/**
 * Horloge virtuelle injectée avant tout script de la page : `requestAnimationFrame` ne rend plus que sur ordre
 * (`window.__vclock.step(n)`), et `performance.now` avance de 1/60 s par image. Le nombre d'images rendues, donc
 * l'état de toute animation, ne dépend plus de l'horloge murale — y compris pour un code qui n'a pas de mode
 * « temps figé » (comparaison avec le dépôt à HEAD). Renvoie l'identifiant du script, pour le retirer.
 */
export async function installVirtualClock(b: Browser): Promise<string> {
  const src = `(() => {
    let t = 0; let q = [];
    performance.now = () => t;
    window.requestAnimationFrame = cb => { q.push(cb); return q.length; };
    window.cancelAnimationFrame = () => {};
    window.__vclock = { step(n) { for (let i = 0; i < n; i++) { t += 1000 / 60; const cbs = q; q = []; for (const cb of cbs) cb(t); } return t; } };
  })();`;
  await b.send('Page.enable');
  const r = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  if (!r.result?.identifier) throw new Error('injection de l\'horloge virtuelle refusée : ' + JSON.stringify(r).slice(0, 300));
  return r.result.identifier as string;
}

/** Saisit une graine dans le panneau du jeu (champ « Graine (Seed) », validé à la perte du focus). */
export const SET_SEED_JS = (seed: string) => `(() => {
  const c = [...document.querySelectorAll('.lil-gui .controller')].find(e => e.querySelector('.name')?.textContent.trim() === 'Graine (Seed)');
  if (!c) return false; const i = c.querySelector('input'); i.focus(); i.value = ${JSON.stringify(seed)};
  i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('blur')); return true; })()`;
