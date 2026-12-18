#!/usr/bin/env node
// H4 — lance la page de démonstration (Vite) et Chromium headless, écrit les captures et metrics.json
// dans tools/probes/reports/<lot>/ (h4 par défaut, p3 avec --set p3). Sans dépendance (WebSocket global de Node ≥ 22).
// Usage (racine du dépôt) : node tools/kit/demo/capture.mjs <cache des packs> [--set h4|p3|v1-kit] [--chrome <chemin>]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const seti = process.argv.indexOf('--set');
const SET = seti > 0 ? process.argv[seti + 1] : 'h4';
const out = join(repo, 'tools/probes/reports', SET);
mkdirSync(out, { recursive: true });
const cache = process.argv[2] && !process.argv[2].startsWith('--') ? resolve(process.argv[2]) : resolve(repo, 'tools/spikes/h0/.cache');
const argi = process.argv.indexOf('--chrome');
const CHROME = argi > 0 ? process.argv[argi + 1] : '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = 5175, DBG = 9334, W = 1600, H = 900;

const SHOTS_P3 = [
  ['p3-village', 'view=village&char=1'],
  ['p3-camp', 'view=camp&char=1'],
  ['p3-sanctuary', 'view=sanctuary&char=1'],
  ['p3-terrace', 'view=terrace'],
  ['p3-terrace-close', 'view=terrace&radius=7'],
  ['p3-corner-close', 'view=corner&radius=6'],
  ['p3-canon', 'view=canon'],
];
const SHOTS_H4 = [
  ['canon', 'view=canon&char=1'],
  ['enclosure', 'view=enclosure&char=1'],
  ['generated-camp', 'view=gen'],
  ['ruin', 'view=ruin'],
  ['crossing', 'view=crossing'],
  ['canon-fallback', 'view=canon&kit=0'],
  ['enclosure-merged-char', 'view=enclosure&char=merged'],
];
// V1 : carte aplanie, scènes écrites à la main (v1-scenes.ts), un héros de 2,5 par scène
const SHOTS_V1 = [
  ['a-camp-props-old-x1', 'scene=v1&view=camp&radius=15&props=old'],
  ['a-camp-props-new-x065', 'scene=v1&view=camp&radius=15'],
  ['b-enclosures-3-families', 'scene=v1&view=enclosures&radius=26'],
  ['b-enclosure-stone', 'scene=v1&view=stone&radius=13'],
  ['b-enclosure-palisade', 'scene=v1&view=palisade&radius=13'],
  ['b-enclosure-fence', 'scene=v1&view=fence&radius=13'],
  ['c-village', 'scene=v1&view=village&radius=16'],
  ['d-canon', 'scene=v1&view=canon'],
];
const SHOTS = SET === 'p3' ? SHOTS_P3 : SET === 'v1-kit' ? SHOTS_V1 : SHOTS_H4;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitHttp(url, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(here, 'vite.config.ts')], { cwd: repo, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, HEROCRAFT_ASSET_CACHE: cache } });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'h4-chrome-'))}`,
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
  const metrics = { renderer: gl.result?.result?.value, viewport: `${W}x${H}`, shots: {} };
  for (const [name, params] of SHOTS) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?hud=0&${params}` });
    let res = null;
    for (let i = 0; i < 400 && !res; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__h4 || null)', returnByValue: true });
      const v = JSON.parse(r.result?.result?.value ?? 'null');
      if (v?.done) res = v;
    }
    await sleep(600);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
    metrics.shots[name] = res;
    console.log(name, res?.error ?? JSON.stringify({ dc: res?.sceneWithoutCharacter?.drawCalls, tris: res?.sceneWithoutCharacter?.activeTris, src: res?.kitSources, inst: res?.kitInstances, charDc: res?.characterDrawCalls }));
  }
  writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  ws.close();
} finally {
  cleanup();
}
