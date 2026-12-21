/**
 * Essai de bout en bout sur ce PC, faute de téléviseur : lance serve.mjs sur le dossier construit, ouvre la page
 * dans Chromium headless en 1920×1080, appuie sur Entrée (comme la touche OK), capture l'accueil, quelques
 * paliers et le récapitulatif, et range le JSON obtenu. Même méthode que tools/h5-demo/capture.ts.
 *
 * Usage (racine du dépôt, après la construction) :
 *   node tools/tv-bench/apercu.mjs [--chrome <chemin>] [--out <dossier>] [--query "mesure=2&chauffe=0.5"]
 *                                  [--captures P2,P5,P10,P11] [--anciens]
 *   --webgl1   Chromium sans WebGL 2 (--disable-webgl2) : vérifie que les paliers qui l'exigent échouent proprement
 *   --retour P9  appuie sur Échap (touche Retour) au début de ce palier : vérifie l'arrêt et le résultat partiel
 *   --anciens  retire avant le chargement les API apparues après Chromium 69 (Array.prototype.flat, at,
 *              Object.fromEntries, WeakRef, globalThis…) : vérifie que la page s'en passe ou que ses replis suffisent.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, d) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : d; };
const CHROME = arg('--chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
const OUT = arg('--out', join(here, 'apercu'));
const QUERY = arg('--query', '');
const SHOTS = arg('--captures', 'P2,P5,P10,P11').split(',');
const OLD = process.argv.includes('--anciens');
const WEBGL1 = process.argv.includes('--webgl1');
const BACK_AT = arg('--retour', null);
const PORT = Number(arg('--port', 8790)), DBG = PORT + 4160, W = 1920, H = 1080;
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitHttp(url, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('délai dépassé : ' + url);
}

const serverLog = [];
const server = spawn(process.execPath, [join(here, 'serve.mjs'), '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', d => { const s = String(d); serverLog.push(s); process.stdout.write('[serveur] ' + s); });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tv-bench-chrome-'))}`,
  `--window-size=${W},${H}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', ...(WEBGL1 ? ['--disable-webgl2'] : []), 'about:blank'
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* fini */ } try { server.kill(); } catch { /* fini */ } };
process.on('exit', cleanup);

/** Retire les API postérieures à Chromium 69 (celles que relève check-compat.mjs, plus quelques autres). */
const REMOVE_RECENT = `(() => {
  const del = (o, k) => { try { delete o[k]; } catch (e) {} };
  del(Array.prototype, 'flat'); del(Array.prototype, 'flatMap'); del(Array.prototype, 'at'); del(String.prototype, 'at');
  del(Array.prototype, 'findLast'); del(Array.prototype, 'findLastIndex'); del(String.prototype, 'replaceAll');
  del(String.prototype, 'matchAll'); del(Object, 'fromEntries'); del(Object, 'hasOwn'); del(Promise, 'allSettled');
  del(Promise, 'any'); del(window, 'WeakRef'); del(window, 'FinalizationRegistry'); del(window, 'structuredClone');
  del(window, 'queueMicrotask'); del(window, 'AggregateError'); del(Object.getPrototypeOf(Int8Array.prototype), 'at');
  del(window, 'globalThis');
  window.__apisRetirees = true;
})();`;

let exitCode = 0;
const consoleLines = [];
try {
  await waitHttp(`http://localhost:${PORT}/`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json();
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled') consoleLines.push(`${m.params.type}: ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ')}`);
    if (m.method === 'Runtime.exceptionThrown') consoleLines.push(`EXCEPTION: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async expr => JSON.parse((await send('Runtime.evaluate', { expression: `JSON.stringify(${expr})`, returnByValue: true })).result?.result?.value ?? 'null');
  const shot = async name => {
    const jpeg = name.endsWith('.jpg');
    const s = await send('Page.captureScreenshot', jpeg ? { format: 'jpeg', quality: 85 } : { format: 'png' });
    writeFileSync(join(OUT, name), Buffer.from(s.result.data, 'base64'));
    console.log('capture', name);
  };
  const key = async (code, key, vk, text) => {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    if (text) await send('Input.dispatchKeyEvent', { type: 'char', key, code, text, unmodifiedText: text, windowsVirtualKeyCode: vk });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  if (OLD) await send('Page.addScriptToEvaluateOnNewDocument', { source: REMOVE_RECENT });
  await send('Page.navigate', { url: `http://localhost:${PORT}/${QUERY ? '?' + QUERY : ''}` });
  for (let i = 0; i < 100 && (await evaluate('window.__tvbench && window.__tvbench.etat')) !== 'accueil'; i++) await sleep(200);
  await sleep(800);
  const prefix = OLD ? 'anciens-' : WEBGL1 ? 'webgl1-' : BACK_AT ? 'retour-' : '';
  await shot(`${prefix}accueil.png`);
  const t0 = Date.now();
  await key('Enter', 'Enter', 13, '\r');
  const done = new Set();
  let last = '';
  for (;;) {
    await sleep(300);
    const s = await evaluate('{ etat: window.__tvbench.etat, palier: window.__tvbench.palier, phase: window.__tvbench.phase }');
    if (s.palier !== last) {
      last = s.palier;
      console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${s.palier}`);
      if (BACK_AT && s.palier === BACK_AT) await key('Escape', 'Escape', 27);
    }
    if (s.etat === 'fin') break;
    if (SHOTS.includes(s.palier) && s.phase === 'mesure' && !done.has(s.palier)) {
      done.add(s.palier);
      await sleep(1500);
      await shot(`${prefix}palier-${s.palier}.jpg`);
    }
    if (Date.now() - t0 > 20 * 60 * 1000) throw new Error('essai trop long');
  }
  await sleep(1000);
  await shot(`${prefix}recapitulatif.png`);
  for (let i = 0; i < 3; i++) await key('ArrowDown', 'ArrowDown', 40);
  await sleep(300);
  await shot(`${prefix}recapitulatif-json.png`);
  const result = await evaluate('window.__tvbench.resultat');
  result.__apisRetirees = await evaluate('!!window.__apisRetirees');
  writeFileSync(join(OUT, `${prefix}resultat-headless.json`), JSON.stringify(result, null, 2) + '\n');
  writeFileSync(join(OUT, `${prefix}console.txt`), consoleLines.join('\n') + '\n');
  console.log(`\nterminé en ${((Date.now() - t0) / 1000).toFixed(0)} s ; état ${result.etat} ; envoi : ${result.envoi}`);
  console.log(`messages de console : ${consoleLines.length} (voir ${prefix}console.txt)`);
  const received = serverLog.join('').match(/résultat reçu/g)?.length ?? 0;
  console.log(`résultats reçus par le serveur : ${received}`);
  if (!received || result.etat !== (BACK_AT ? 'interrompu' : 'terminé')) exitCode = 1;
  ws.close();
} catch (e) {
  console.error(e);
  exitCode = 1;
} finally {
  cleanup();
  await sleep(300);
  process.exit(exitCode);
}
