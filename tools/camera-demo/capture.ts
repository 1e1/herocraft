/**
 * MAQUETTE caméra — planches et captures : lance Vite (tools/camera-demo) et Chromium headless.
 * Usage (racine du dépôt) : npx vite-node tools/camera-demo/capture.ts [--set base|plateaux] [--chrome <chemin>] [--out <dossier>] [--seed s46] [--only S2]
 *   --set plateaux : essai croisé avec les plateaux du cœur (large et carré : S2 et S4 en fixe, continu, cran90 ;
 *                    trois zooms ; vue entière de actuel, large, carre, grandCarre), graine s1 par défaut
 *   CAM_PORT (variable d'environnement) : port de Vite, défaut 5177 ; le port de débogage de Chromium en dérive.
 * Sortie (défaut tools/probes/reports/explo-camera) :
 *   planche-<scénario>-<mode>[-<PI>].jpg   12 images à intervalles réguliers (1280×720 chacune, réduites en grille)
 *   zoom-<zoom>-<scénario>.jpg             captures isolées 1920×1080, une par zoom
 *   occultation-<…>.jpg                    première image où un héros a le torse caché (s'il y en a)
 *   capture.json                           légendes, écart de projection maquette / Babylon
 * Les images intermédiaires restent dans un dossier temporaire.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = resolve(arg('--out') ?? join(repo, 'tools/probes/reports/explo-camera'));
const SEED = arg('--seed') ?? 's46';
const ONLY = arg('--only');
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'camera-demo-'));
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.CAM_PORT ?? 5177), DBG = PORT + 4160;

interface Job { name: string; params: string; kind: 'planche' | 'zoom' | 'occ' | 'direct'; at?: number }
const MODES = ['fixe', 'continu', 'cran90', 'cran60'];
const SET = arg('--set') ?? 'base';
const jobs: Job[] = [];
if (SET === 'plateaux') {
  // Essai croisé avec les plateaux du cœur : graine s1 (choisie avant de regarder), large et carré
  const BS = arg('--boards')?.split(',') ?? ['large', 'carre'];
  const SD = arg('--seed') ?? 's1';
  for (const b of BS) {
    for (const m of ['fixe', 'continu', 'cran90']) {
      jobs.push({ name: `planche-${b}-S2-${m}`, params: `board=${b}&seed=${SD}&scenario=S2&mode=${m}`, kind: 'planche' });
      jobs.push({ name: `planche-${b}-S4-${m}-bary-dezoom`, params: `board=${b}&seed=${SD}&scenario=S4&mode=${m}&poi=bary-dezoom`, kind: 'planche' });
    }
    for (const z of ['entier', 'moyen', 'proche']) jobs.push({ name: `zoom-${b}-${z}-S1`, params: `board=${b}&seed=${SD}&scenario=S1&mode=continu&zoom=${z}`, kind: 'zoom', at: 0.5 });
  }
  for (const b of ['actuel', 'large', 'carre', 'grandCarre']) jobs.push({ name: `entier-${b}`, params: `board=${b}&seed=${SD}&scenario=S4&mode=fixe&zoom=entier&poi=barycentre`, kind: 'zoom', at: 0.45 });
} else {
  for (const s of ['S1', 'S2', 'S3', 'S4']) for (const m of MODES) jobs.push({ name: `planche-${s}-${m}${s === 'S4' ? '-barycentre' : ''}`, params: `seed=${SEED}&scenario=${s}&mode=${m}${s === 'S4' ? '&poi=barycentre' : ''}`, kind: 'planche' });
  jobs.push({ name: 'planche-S4-continu-bary-dezoom', params: `seed=${SEED}&scenario=S4&mode=continu&poi=bary-dezoom`, kind: 'planche' });
  jobs.push({ name: 'planche-S4-continu-actif', params: `seed=${SEED}&scenario=S4&mode=continu&poi=actif`, kind: 'planche' });
  jobs.push({ name: 'planche-mosaique-S2-continu', params: `seed=s1&big=1&scenario=S2&mode=continu`, kind: 'planche' });
  for (const z of ['entier', 'moyen', 'proche']) {
    jobs.push({ name: `zoom-${z}-S1`, params: `seed=${SEED}&scenario=S1&mode=continu&zoom=${z}`, kind: 'zoom', at: 0.5 });
    jobs.push({ name: `zoom-${z}-S4`, params: `seed=${SEED}&scenario=S4&mode=continu&poi=bary-dezoom&zoom=${z}`, kind: 'zoom', at: 0.45 });
  }
  jobs.push({ name: 'zoom-entier-mosaique', params: `seed=s1&big=1&scenario=S1&mode=fixe&zoom=entier`, kind: 'zoom', at: 0.3 });
  jobs.push({ name: 'occultation-S3-continu', params: `seed=${SEED}&scenario=S3&mode=continu`, kind: 'occ' });
  jobs.push({ name: 'occultation-S1-cran60', params: `seed=${SEED}&scenario=S1&mode=cran60`, kind: 'occ' });
  // Essai du mode direct : 4 héros, touches et clic envoyés par le protocole de débogage
  jobs.push({ name: 'direct-4-heros', params: `seed=${SEED}&heros=4&mode=continu&poi=bary-dezoom`, kind: 'direct' });
}
const todo = ONLY ? jobs.filter(j => j.name.includes(ONLY)) : jobs;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--config', join(repo, 'tools/camera-demo/vite.config.ts')], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CAM_PORT: String(PORT) } });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cam-chrome-'))}`,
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
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  const viewport = (width: number, height: number) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shoot = async (file: string, quality = 80) => {
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality });
    writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  };
  const open = async (params: string) => {
    await send('Page.navigate', { url: `http://localhost:${PORT}/?aide=0&${params}` });
    for (let i = 0; i < 600; i++) {
      await sleep(200);
      const v = await evalJs('JSON.stringify(window.__cam ? { ready: !!window.__cam.ready, error: window.__cam.error ?? null, frames: window.__cam.frames, notes: window.__cam.notes } : null)');
      const o = JSON.parse(v ?? 'null');
      if (o?.error) throw new Error(o.error);
      if (o?.ready) return o as { frames: number; notes: string[] };
    }
    throw new Error('page non prête : ' + params);
  };

  const report: Record<string, unknown> = { seed: SEED, jobs: {} };
  let maxProj = 0, noProj = 0, projChecks = 0;
  for (const job of todo) {
    try {
      const W = job.kind === 'planche' ? 1280 : 1920, H = job.kind === 'planche' ? 720 : 1080;
      await viewport(W, H);
      const page = await open(job.params);
      await sleep(500);
      if (job.kind === 'direct') {
        const key = async (k: string, code: string, vk: number) => {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
        };
        const hudOf = () => evalJs('document.getElementById("hud").textContent');
        const before = await hudOf();
        const anchorsOf = async () => JSON.stringify(await evalJs('window.__cam.anchors()'));
        const a0 = await anchorsOf();
        for (let i = 0; i < 3; i++) { await key('ArrowUp', 'ArrowUp', 38); await sleep(400); }
        await key('Tab', 'Tab', 9); await sleep(200);
        for (let i = 0; i < 3; i++) { await key('ArrowRight', 'ArrowRight', 39); await sleep(400); }
        const a1 = await anchorsOf();
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1300, y: 750, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1300, y: 750, button: 'left', clickCount: 1 });
        await sleep(4000);
        const a2 = await anchorsOf();
        const click = await evalJs('window.__cam.lastClick()');
        await key('z', 'KeyZ', 90); await sleep(1500);
        const after = await hudOf();
        await shoot(join(out, `${job.name}.jpg`), 85);
        (report.jobs as any)[job.name] = { params: job.params, hudBefore: before, hudAfter: after, anchors: { start: a0, afterKeys: a1, afterClick: a2 }, click, keys: 'ArrowUp×3, Tab, ArrowRight×3, clic (1300,750), z' };
        console.log(job.name, 'ok');
        continue;
      }
      if (job.kind === 'planche') {
        const shots: any[] = [];
        for (let k = 0; k < 12; k++) {
          const f = Math.round((k * (page.frames - 1)) / 11);
          const info = await evalJs(`window.__cam.seek(${f})`);
          projChecks++; if (info.projErrPx < 0) noProj++; maxProj = Math.max(maxProj, info.projErrPx);
          const file = join(tmp, `${job.name}-${k}.jpg`);
          await shoot(file, 75);
          shots.push({ ...info, file });
        }
        const cap = (s: any) => `t=${s.t.toFixed(1)} s · θ ${s.theta.toFixed(0)}° · ω ${s.omega.toFixed(0)}°/s${s.dead ? ' · GELÉ' : ''} · ` +
          s.heroes.map((h: any, i: number) => `${i + 1}:${h.vis ? 'ok' : 'HORS'}${h.torso ? '/TORSE' : h.foot ? '/pied' : ''}`).join(' ');
        const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#eee;font:15px monospace}
h1{font-size:18px;margin:6px 8px}.g{display:grid;grid-template-columns:repeat(4,480px);gap:0}figure{margin:0}img{width:480px;height:270px;display:block}
figcaption{height:22px;padding:2px 4px;white-space:nowrap;overflow:hidden;font-size:12px}</style>
<h1>${job.name} — ${job.params} — ${page.notes.join(' ; ')}</h1><div class="g">${shots.map(s => `<figure><img src="${pathToFileURL(s.file).href}"><figcaption>${cap(s)}</figcaption></figure>`).join('')}</div>`;
        const htmlFile = join(tmp, `${job.name}.html`);
        writeFileSync(htmlFile, html);
        await viewport(1920, 36 + 3 * (270 + 26));
        await send('Page.navigate', { url: pathToFileURL(htmlFile).href });
        await sleep(800);
        await shoot(join(out, `${job.name}.jpg`), 82);
        (report.jobs as any)[job.name] = { params: job.params, notes: page.notes, frames: page.frames, shots: shots.map(({ file, ...s }) => s) };
      } else {
        let f: number;
        if (job.kind === 'occ') {
          const occ: number[] = await evalJs('window.__cam.occFrames()');
          if (!occ.length) { (report.jobs as any)[job.name] = { params: job.params, occFrames: 0 }; console.log(job.name, 'aucune image occultée'); continue; }
          f = occ[Math.floor(occ.length / 2)];
          (report.jobs as any)[job.name] = { params: job.params, occFrames: occ.length, first: occ[0], last: occ[occ.length - 1] };
        } else f = Math.round(job.at! * (page.frames - 1));
        const info = await evalJs(`window.__cam.seek(${f})`);
        projChecks++; if (info.projErrPx < 0) noProj++; maxProj = Math.max(maxProj, info.projErrPx);
        await sleep(300);
        await shoot(join(out, `${job.name}.jpg`), 85);
        (report.jobs as any)[job.name] = { ...((report.jobs as any)[job.name] ?? {}), params: job.params, frame: f, info };
      }
      console.log(job.name, 'ok');
    } catch (e) {
      failures++;
      console.error(job.name, 'ÉCHEC', e);
      (report.jobs as any)[job.name] = { error: String(e) };
    }
  }
  report.projection = { checks: projChecks, withoutVisiblePoint: noProj, maxErrorPx: maxProj };
  writeFileSync(join(out, ONLY ? `capture-${ONLY}.json` : SET === 'plateaux' ? 'capture-plateaux.json' : 'capture.json'), JSON.stringify(report, null, 1) + '\n');
  console.log('écart de projection maquette / Babylon, max :', maxProj.toFixed(4), 'px sur', projChecks - noProj, 'images vérifiées');
  ws.close();
} catch (e) {
  failures++;
  console.error(e);
} finally {
  cleanup();
  process.exit(failures ? 1 : 0);
}
