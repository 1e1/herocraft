#!/usr/bin/env node
// P2 — lance la page de démonstration (Vite) et Chromium headless, écrit les captures et un JSON de mesures.
// Sans dépendance (WebSocket global de Node ≥ 22). Même méthode que tools/kit/demo/capture.mjs.
// Usage (racine du dépôt) : node tools/characters/demo/capture.mjs <sortie> <nom>=<paramètres d'URL> … [--chrome <chemin>]
//   ex. node tools/characters/demo/capture.mjs tools/probes/reports/p2 s10-terrasses='seed=s10&view=crater'
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const args = process.argv.slice(2);
const argi = args.indexOf('--chrome');
const CHROME = argi >= 0 ? args.splice(argi, 2)[1] : '/Applications/Chromium.app/Contents/MacOS/Chromium';
const out = resolve(args.shift());
const SHOTS = args.map(a => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)]; });
mkdirSync(out, { recursive: true });
const PORT = 5176, DBG = 9335, W = 1600, H = 900;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitHttp(url, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(here, 'vite.config.ts')], { cwd: repo, stdio: ['ignore', 'pipe', 'inherit'] });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'p2-chrome-'))}`,
  `--window-size=${W},${H}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch {} try { vite.kill(); } catch {} };
process.on('exit', cleanup);

try {
  await waitHttp(`http://localhost:${PORT}/`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const gl = await send('Runtime.evaluate', { expression: `(()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2');if(!g)return 'no webgl2';const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)})()`, returnByValue: true });
  const metricsPath = join(out, 'metrics.json');
  const metrics = existsSync(metricsPath) ? JSON.parse(readFileSync(metricsPath, 'utf8')) : { shots: {} };
  metrics.renderer = gl.result?.result?.value; metrics.viewport = `${W}x${H}`;
  for (const [name, params] of SHOTS) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?hud=0&${params}` });
    let res = null;
    for (let i = 0; i < 400 && !res; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__p2 || null)', returnByValue: true });
      const v = JSON.parse(r.result?.result?.value ?? 'null');
      if (v?.done) res = v;
    }
    await sleep(800);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
    metrics.shots[name] = { params, ...res };
    console.log(name, res?.error ?? JSON.stringify({ hero: res?.hero, dc: res?.withHero?.drawCalls, dcNoHero: res?.withoutHero?.drawCalls }));
  }
  writeFileSync(metricsPath, JSON.stringify(metrics, null, 2) + '\n');
  ws.close();
} finally {
  cleanup();
}
