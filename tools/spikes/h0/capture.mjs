#!/usr/bin/env node
// H0 — lance la page d'essai (Vite) et Chromium headless, capture chaque variante en PNG
// et écrit les mesures de rendu en JSON. Sans dépendance (WebSocket global de Node ≥ 22).
// Usage (depuis la racine du dépôt) : node tools/spikes/h0/capture.mjs [--chrome <chemin>]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const out = join(repo, 'tools/probes/reports/h0/captures');
mkdirSync(out, { recursive: true });
const argi = process.argv.indexOf('--chrome');
const CHROME = argi > 0 ? process.argv[argi + 1] : '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = 5174, DBG = 9333, W = 1600, H = 900;

const VARIANTS = [
  ['s1-full', 'scale=1&wallH=full'],
  ['s1-h12', 'scale=1&wallH=1.2'],
  ['s05-full', 'scale=0.5&wallH=full'],
  ['s05-h12', 'scale=0.5&wallH=1.2'],
  ['s1-low', 'scale=1&low=1'],
  ['s05-low', 'scale=0.5&low=1'],
  ['s05-h12-noatlas', 'scale=0.5&wallH=1.2&atlas=0'],
];
const SHOTS = [];
for (const [n, p] of VARIANTS) SHOTS.push([n + '-canon', p + '&view=canon']);
for (const [n, p] of VARIANTS.slice(0, 6)) SHOTS.push([n + '-close', p + '&view=close']);
SHOTS.push(['s1-full-back', 'scale=1&wallH=full&view=back']);
SHOTS.push(['s05-h12-back', 'scale=0.5&wallH=1.2&view=back']);
SHOTS.push(['s1-full-close-nocull', 'scale=1&wallH=full&view=close&cull=0']);
SHOTS.push(['s1-full-close-nofix', 'scale=1&wallH=full&view=close&fix=0']);
SHOTS.push(['s05-h12-close-noatlas', 'scale=0.5&wallH=1.2&view=close&atlas=0']);
SHOTS.push(['s05-h12-close-char25', 'scale=0.5&wallH=1.2&view=close&charScale=1.014']);
SHOTS.push(['s1-full-close-char25', 'scale=1&wallH=full&view=close&charScale=1.014']);

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(here, 'vite.config.ts')], { cwd: repo, stdio: ['ignore', 'pipe', 'inherit'] });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'h0-chrome-'))}`,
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
  const metrics = { renderer: gl.result?.result?.value, shots: {} };
  console.log('WebGL renderer:', metrics.renderer);
  for (const [name, params] of SHOTS) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?hud=0&${params}` });
    let res = null;
    for (let i = 0; i < 300 && !res; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__h0 || null)', returnByValue: true });
      const v = JSON.parse(r.result?.result?.value ?? 'null');
      if (v?.done) res = v;
    }
    await sleep(500);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
    metrics.shots[name] = res;
    console.log(name, res?.error ?? JSON.stringify({ dc: res?.drawCalls, tris: res?.activeTris, src: res?.kitSourceMeshes, inst: res?.kitInstances }));
  }
  writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 2));
  ws.close();
} finally {
  cleanup();
}
