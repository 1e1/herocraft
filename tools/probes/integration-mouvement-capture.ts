/**
 * Essai du déplacement animé dans le JEU RÉEL (Chromium sans tête, plateau 72×40, caméra de suivi) [SPEC-MOV-001].
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/integration-mouvement-capture.ts [--chrome <chemin>]
 *   HM_PORT (variable d'environnement) : port de Vite, défaut 5193 ; le port de débogage de Chromium en dérive.
 * Tout passe par de vrais clics sur le canvas ; l'état est lu par `window.__herocraft` (lecture seule).
 * Scènes, trouvées par calcul autour du héros : ligne droite (clic simple), demi-tour, montée d'une marche de
 * terrasse, second clic pendant un déplacement. Pour chacune : captures aussi rapides que possible pendant le
 * trajet, 12 retenues à intervalles réguliers et recadrées autour du héros (planche), trajectoire, cap, hauteur
 * du pied le plus bas au-dessus du sol, draw calls.
 * Sortie : tools/probes/reports/integration-mouvement/{planche-*.jpg, vue-suivi.jpg, capture.json} ; `trace` de chaque
 * scène : [distance, vitesse, cap en degrés, hauteur du pied le plus bas, x, y] par capture.
 * Code de sortie 0 seulement si chaque scène a été jouée et vérifiée.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_TERRACE_STEPS, TERRACE_HEIGHT_SCALE } from '../../src/core/terrain/surface';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const out = join(repo, 'tools/probes/reports/integration-mouvement');
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'hm-shots-'));
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.HM_PORT ?? 5193), DBG = PORT + 4160;
const PALIER = TERRACE_HEIGHT_SCALE / DEFAULT_TERRACE_STEPS; // palier des terrasses (amplitude fixe 3,8)
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 300) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

const vite = spawn(process.execPath, [join(repo, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'hm-chrome-'))}`,
  '--window-size=1920,1080', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--allow-file-access-from-files', 'about:blank'
], { stdio: 'ignore' });
const cleanup = () => { try { chrome.kill(); } catch { /* fini */ } try { vite.kill(); } catch { /* fini */ } };
process.on('exit', cleanup);

type P = { x: number; y: number };
interface Shot { file: string; motion: any; feet: any; drawCalls: number | null; moving: boolean; hero: P; screen: P | null }

let failures = 0;
const report: Record<string, any> = { scenes: {} };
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
  const J = async (expr: string) => JSON.parse(await evalJs(`JSON.stringify(${expr})`) ?? 'null');
  const click = async (x: number, y: number) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const screenOf = (p: P) => J(`__herocraft.gridToScreen(${p.x}, ${p.y})`) as Promise<P | null>;
  const visible = (s: P | null) => !!s && s.x > 380 && s.x < 1880 && s.y > 120 && s.y < 1040;
  const clickTile = async (p: P) => { const s = await screenOf(p); if (!visible(s)) throw new Error(`tuile (${p.x}, ${p.y}) hors écran`); await click(Math.round(s!.x), Math.round(s!.y)); return s!; };
  const state = () => J('({ hero: __herocraft.hero(), moving: __herocraft.moving(), motion: __herocraft.motion(), hud: __herocraft.hud() })');
  const waitStop = async (ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (!(await J('__herocraft.moving()'))) return true; await sleep(100); } return false; };

  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  for (let i = 0; i < 600; i++) { await sleep(200); if (await evalJs('typeof window.__herocraft === "object"')) break; }
  await sleep(8000); // kit, personnage, premières images
  // Le panneau de réglages (lil-gui) masque une partie des vignettes : caché pour les captures seulement.
  await evalJs(`(() => { const st = document.createElement('style'); st.textContent = '.lil-gui.root { display: none !important; }'; document.head.appendChild(st); return true; })()`);
  const map = await J('(({ width, height, seed, clearance }) => ({ width, height, seed, clearance }))(__herocraft.map())');
  const terr = await J('__herocraft.terrain()');
  const W = map.width, H = map.height;
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x <= W - 2 && y <= H - 2 && map.clearance[y][x] >= 2;
  const step = (a: P, dx: number, dy: number) => ok(a.x + dx, a.y + dy) && (!(dx && dy) || (ok(a.x + dx, a.y) && ok(a.x, a.y + dy)));
  const by = (p: P) => terr.baseY[p.y][p.x] as number;
  const neutral = (p: P) => (terr.ground[p.y][p.x] as string).split(',').every((g: string) => g === 'chemin' || g === 'salle');
  const reach = (from: P) => {
    const seen = new Set([from.y * W + from.x]); const q = [from];
    while (q.length) { const c = q.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (step(c, dx, dy)) { const k = (c.y + dy) * W + c.x + dx; if (!seen.has(k)) { seen.add(k); q.push({ x: c.x + dx, y: c.y + dy }); } } }
    return seen;
  };
  report.map = { width: W, height: H, seed: map.seed };

  // Vue de suivi au repos : capture et draw calls (29 avant l'intégration)
  const dcRest: number[] = [];
  for (let i = 0; i < 5; i++) { dcRest.push((await J('__herocraft.camera()')).drawCalls); await sleep(300); }
  const sh = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  writeFileSync(join(out, 'vue-suivi.jpg'), Buffer.from(sh.result.data, 'base64'));
  report.drawCallsRepos = dcRest;

  /** Captures pendant un trajet (déjà lancé), jusqu'à l'arrêt + `tail` ms. */
  async function record(name: string, tail = 700, onShot?: (i: number, shot: Shot) => Promise<void>): Promise<Shot[]> {
    const shots: Shot[] = [];
    let stoppedAt = 0;
    for (let i = 0; i < 400; i++) {
      const s = await J('({ motion: __herocraft.motion(), feet: __herocraft.feet(), dc: __herocraft.camera().drawCalls, moving: __herocraft.moving(), hero: __herocraft.hero() })');
      const c = await screenOf({ x: s.motion.pos.x + 0.5, y: s.motion.pos.y + 0.5 });
      const file = join(tmp, `${name}-${i}.jpg`);
      const clip = c ? { x: Math.max(0, Math.min(1920 - 480, c.x - 240)), y: Math.max(0, Math.min(1080 - 270, c.y - 190)), width: 480, height: 270, scale: 1 } : undefined;
      const img = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85, ...(clip ? { clip } : {}) });
      writeFileSync(file, Buffer.from(img.result.data, 'base64'));
      const shot: Shot = { file, motion: s.motion, feet: s.feet, drawCalls: s.dc, moving: s.moving, hero: s.hero, screen: c };
      shots.push(shot);
      if (onShot) await onShot(i, shot);
      if (!s.moving) { stoppedAt ||= Date.now(); if (Date.now() - stoppedAt > tail) break; }
    }
    return shots;
  }

  /** Planche de 12 vignettes à intervalles réguliers (par indice de capture), légendées. */
  async function planche(name: string, title: string, shots: Shot[]) {
    const pick = Array.from({ length: 12 }, (_, k) => shots[Math.round((k * (shots.length - 1)) / 11)]);
    const cap = (s: Shot) => { const m = s.motion; const smp = m.sample; return `d=${m.distance.toFixed(2)} v=${m.v.toFixed(2)} cap ${Math.round((m.heading * 180 / Math.PI + 360) % 360)}°${smp ? ` sol ${smp.fGround.toFixed(2)} rel ${smp.fRelief.toFixed(2)} vir ${smp.fTurn.toFixed(2)}` : ' arrêt'}${s.feet ? ` pied ${s.feet.gap.toFixed(2)}` : ''}`; };
    const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#eee;font:15px monospace}
h1{font-size:16px;margin:6px 8px;white-space:nowrap;overflow:hidden}.g{display:grid;grid-template-columns:repeat(4,480px);gap:0}figure{margin:0}img{width:480px;height:270px;display:block}
figcaption{height:22px;padding:2px 4px;white-space:nowrap;overflow:hidden;font-size:12px}</style>
<h1>${name} — ${title}</h1><div class="g">${pick.map(s => `<figure><img src="${pathToFileURL(s.file).href}"><figcaption>${cap(s)}</figcaption></figure>`).join('')}</div>`;
    const f = join(tmp, `${name}.html`);
    writeFileSync(f, html);
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 34 + 3 * (270 + 26), deviceScaleFactor: 1, mobile: false });
    // nouvel onglet : le jeu continue de tourner dans le premier
    const t = await send('Target.createTarget', { url: pathToFileURL(f).href });
    const tl = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json() as { id: string; webSocketDebuggerUrl: string }[];
    const tws = new WebSocket(tl.find(x => x.id === t.result.targetId)!.webSocketDebuggerUrl);
    await new Promise(r => { tws.onopen = r; });
    let tid = 0; const tp = new Map<number, (m: any) => void>();
    tws.onmessage = ev => { const m = JSON.parse(String(ev.data)); if (m.id && tp.has(m.id)) { tp.get(m.id)!(m); tp.delete(m.id); } };
    const tsend = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++tid; tp.set(i, r); tws.send(JSON.stringify({ id: i, method, params })); });
    await tsend('Emulation.setDeviceMetricsOverride', { width: 1920, height: 34 + 3 * (270 + 26), deviceScaleFactor: 1, mobile: false });
    await sleep(800);
    const img = await tsend('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(img.result.data, 'base64'));
    tws.close();
    await send('Target.closeTarget', { targetId: t.result.targetId });
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  }

  /** Contrôles communs d'un trajet : continuité (|Δposition| ≤ Δdistance), pied jamais sous le sol, draw calls. */
  function checks(shots: Shot[]) {
    let maxExcess = 0, maxTurn = 0;
    for (let i = 1; i < shots.length; i++) {
      const a = shots[i - 1].motion, b = shots[i].motion;
      const dp = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y), dd = b.distance - a.distance;
      maxExcess = Math.max(maxExcess, dp - dd);
      let dh = Math.abs(b.heading - a.heading); if (dh > Math.PI) dh = 2 * Math.PI - dh;
      maxTurn = Math.max(maxTurn, dh * 180 / Math.PI);
    }
    const gaps = shots.filter(s => s.feet).map(s => s.feet.gap as number);
    const dcs = shots.map(s => s.drawCalls).filter((x): x is number => x !== null);
    // caméra de suivi : le pied du héros (centre de l'empreinte) reste-t-il dans le cadre, et à quelle distance du centre ?
    const scr = shots.map(s => s.screen);
    const off = scr.filter((p): p is P => !!p).map(p => Math.hypot(p.x - 960, p.y - 540));
    return {
      trace: shots.map(s => [+s.motion.distance.toFixed(3), +s.motion.v.toFixed(2), Math.round(s.motion.heading * 180 / Math.PI), s.feet ? +s.feet.gap.toFixed(3) : null, +s.motion.pos.x.toFixed(2), +s.motion.pos.y.toFixed(2)]),
      captures: shots.length, sautMaxHorsTrajet: +maxExcess.toFixed(4), plusGrandeRotationEntreDeuxCaptures: +maxTurn.toFixed(1),
      piedPlusBasMin: gaps.length ? +Math.min(...gaps).toFixed(3) : null, piedPlusBasMax: gaps.length ? +Math.max(...gaps).toFixed(3) : null,
      drawCallsMinMax: dcs.length ? [Math.min(...dcs), Math.max(...dcs)] : null,
      herosHorsCadre: scr.filter(p => !p).length, ecartAuCentreEcranPxMax: off.length ? Math.round(Math.max(...off)) : null
    };
  }

  const scene = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); console.log(name, 'ok'); } catch (e) { failures++; report.scenes[name] = { ...(report.scenes[name] ?? {}), error: String(e) }; console.error(name, 'ÉCHEC', e); }
  };

  // ---- 1. ligne droite (clic simple)
  let lineStart: P | null = null;
  await scene('ligne', async () => {
    const s0 = await state(); const a: P = s0.hero;
    let best: { end: P; n: number; d: P } | null = null;
    for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      let n = 0;
      while (n < 9) { const p = { x: a.x + d.x * (n + 1), y: a.y + d.y * (n + 1) }; if (!ok(p.x, p.y) || Math.abs(by(p) - by(a)) > 1e-6) break; n++; }
      const end = { x: a.x + d.x * n, y: a.y + d.y * n };
      if (n >= 5 && (!best || n > best.n) && visible(await screenOf(end))) best = { end, n, d };
    }
    if (!best) throw new Error('aucune ligne droite plate de 5 ancres visible depuis le héros');
    lineStart = { ...a };
    await clickTile(best.end);
    const shots = await record('ligne');
    const s1 = await state();
    const c = checks(shots);
    report.scenes.ligne = { depart: a, cible: best.end, arrivee: s1.hero, arriveSurLaCible: s1.hero.x === best.end.x && s1.hero.y === best.end.y, ...c };
    if (!report.scenes.ligne.arriveSurLaCible || c.sautMaxHorsTrajet > 0.01) throw new Error('clic simple : arrivée ou continuité en défaut ' + JSON.stringify(report.scenes.ligne));
    await planche('planche-ligne', `clic simple, ligne droite de ${best.n} tuiles (${a.x},${a.y}) → (${best.end.x},${best.end.y})`, shots);
  });

  // ---- 2. demi-tour : retour au point de départ
  await scene('demi-tour', async () => {
    if (!lineStart) throw new Error('pas de ligne');
    await sleep(1500);
    const s0 = await state();
    await clickTile(lineStart);
    const shots = await record('demi-tour');
    const s1 = await state();
    const c = checks(shots);
    report.scenes['demi-tour'] = { depart: s0.hero, capDepart: s0.motion.heading, cible: lineStart, arrivee: s1.hero, arriveSurLaCible: s1.hero.x === lineStart.x && s1.hero.y === lineStart.y, ...c };
    if (!report.scenes['demi-tour'].arriveSurLaCible || c.sautMaxHorsTrajet > 0.01) throw new Error('demi-tour en défaut');
    await planche('planche-demi-tour', `demi-tour : retour (${s0.hero.x},${s0.hero.y}) → (${lineStart.x},${lineStart.y})`, shots);
  });

  // ---- 3. montée d'une marche de terrasse
  await scene('montee', async () => {
    await sleep(1000);
    const s0 = await state();
    const R = reach(s0.hero);
    const cands: { p: P; d: P; dist: number }[] = [];
    for (const k of R) {
      const p = { x: k % W, y: Math.floor(k / W) };
      const dist = Math.hypot(p.x - s0.hero.x, p.y - s0.hero.y);
      if (dist > 14) continue;
      for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
        let good = true;
        for (let i = 0; i <= 8 && good; i++) { const q = { x: p.x + d.x * i, y: p.y + d.y * i }; good = ok(q.x, q.y) && Math.abs(by(q) - (by(p) + (i >= 5 ? PALIER : 0))) < 1e-4; }
        if (good) cands.push({ p, d, dist });
      }
    }
    cands.sort((a, b) => a.dist - b.dist);
    if (!cands.length) throw new Error('aucune marche à gravir à moins de 14 tuiles');
    let done = false;
    for (const c of cands.slice(0, 12)) {
      if (!visible(await screenOf(c.p))) continue;
      await clickTile(c.p);
      await waitStop();
      await sleep(2500); // la caméra finit de glisser
      const end = { x: c.p.x + c.d.x * 8, y: c.p.y + c.d.y * 8 };
      if (!visible(await screenOf(end))) continue;
      await clickTile(end);
      const shots = await record('montee');
      const s1 = await state();
      const ch = checks(shots);
      report.scenes.montee = { depart: c.p, direction: c.d, cible: end, arrivee: s1.hero, arriveSurLaCible: s1.hero.x === end.x && s1.hero.y === end.y, coteDepart: by(c.p), coteArrivee: by(end), ...ch };
      if (!report.scenes.montee.arriveSurLaCible) throw new Error('montée : arrivée en défaut');
      await planche('planche-montee', `montée d'une marche (+${PALIER.toFixed(3)}) : (${c.p.x},${c.p.y}) → (${end.x},${end.y}), 4 tuiles à plat, la marche, 3 tuiles à plat`, shots);
      done = true;
      break;
    }
    if (!done) throw new Error('aucune montée jouable à l\'écran');
  });

  // ---- 4. second clic pendant le déplacement
  await scene('second-clic', async () => {
    await sleep(1500);
    const s0 = await state();
    const R = reach(s0.hero);
    const far: { p: P; d: number }[] = [];
    for (const k of R) { const p = { x: k % W, y: Math.floor(k / W) }; const d = Math.hypot(p.x - s0.hero.x, p.y - s0.hero.y); if (d >= 7 && d <= 11) far.push({ p, d }); }
    let first: P | null = null;
    for (const f of far) if (visible(await screenOf(f.p))) { first = f.p; break; }
    if (!first) throw new Error('pas de première cible visible');
    const d0 = s0.motion.distance;
    await clickTile(first);
    let second: P | null = null, atSecond: any = null;
    const shots = await record('second-clic', 700, async (i, shot) => {
      // en pleine course (au moins 1,6 tuile parcourue, vitesse > 2 t/s), entre deux ancres
      const p = shot.motion.pos;
      if (second || !shot.moving || shot.motion.distance - d0 < 1.6 || shot.motion.v < 2 || (Number.isInteger(p.x) && Number.isInteger(p.y))) return;
      // en route : nouvelle cible à angle droit (ou plus) de la marche, à 5…8 tuiles de la position courante
      const pos = p, h = shot.motion.heading;
      for (const k of R) {
        const p = { x: k % W, y: Math.floor(k / W) };
        const dx = p.x - pos.x, dy = p.y - pos.y, d = Math.hypot(dx, dy);
        if (d < 5 || d > 8) continue;
        if ((dx * Math.cos(h) + dy * Math.sin(h)) / d > -0.3) continue; // vers l'arrière ou de côté
        if (!visible(await screenOf(p))) continue;
        atSecond = { capture: i, motion: shot.motion, prochaineAncre: shot.motion.next };
        await clickTile(p);
        second = p;
        break;
      }
    });
    const s1 = await state();
    const c = checks(shots);
    // après le second clic : la première ancre entière atteinte doit être la « prochaine ancre » du moment
    const after = shots.slice((atSecond?.capture ?? 0) + 1);
    const firstAnchorAfter = after.map(s => s.hero).find(h => !(h.x === atSecond?.motion?.next?.x && h.y === atSecond?.motion?.next?.y) && !(h.x === shots[atSecond?.capture ?? 0].hero.x && h.y === shots[atSecond?.capture ?? 0].hero.y));
    report.scenes['second-clic'] = {
      depart: s0.hero, premiereCible: first, secondeCible: second, auSecondClic: atSecond, arrivee: s1.hero,
      arriveSurLaSeconde: !!second && s1.hero.x === second.x && s1.hero.y === second.y,
      ancresApresLeClic: [...new Set(after.map(s => `${s.hero.x},${s.hero.y}`))].slice(0, 6), premiereAncreDifferente: firstAnchorAfter ?? null,
      vitesseJusteAvantApres: atSecond ? [atSecond.motion.v, after[0]?.motion.v ?? null] : null, ...c
    };
    if (!second || !atSecond?.motion || atSecond.motion.v < 2 || !report.scenes['second-clic'].arriveSurLaSeconde || c.sautMaxHorsTrajet > 0.01) throw new Error('second clic en défaut ' + JSON.stringify(report.scenes['second-clic']));
    await planche('planche-second-clic', `second clic en route : vers (${first.x},${first.y}) puis, à d=${atSecond.motion.distance.toFixed(2)}, vers (${second.x},${second.y}) ; prochaine ancre au clic (${atSecond.prochaineAncre.x},${atSecond.prochaineAncre.y})`, shots);
  });

  report.erreursPage = pageErrors;
  if (pageErrors.length) { failures++; console.error('erreurs de la page', pageErrors); }
  writeFileSync(join(out, 'capture.json'), JSON.stringify(report, null, 1) + '\n');
  ws.close();
} catch (e) {
  failures++;
  console.error(e);
} finally {
  cleanup();
  process.exit(failures ? 1 : 0);
}
