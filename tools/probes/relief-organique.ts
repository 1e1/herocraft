/**
 * Captures du relief organique (rapport : tools/probes/reports/relief-organique/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/relief-organique.ts <etat|final> [--chrome <chemin>] [--seeds s1,s7]
 *   etat   état des lieux AVANT correction : jeu tel quel, interrupteur « Terrasses » du panneau décoché à la main,
 *          rendu actuel puis toon + cartes, vue de jeu et vue entière          → etat/
 *   final  après correction : relief par défaut (organique), (a) rendu actuel et (c) toon + cartes, deux vues ;
 *          pour la première graine, la même vue en terrasses (`relief=terrasses`) → final/
 *   budget draw calls en organique, 6 graines, (a) et (c), deux vues → budget.md
 * JPEG seulement (dossier léger), 1920×1080, temps figé, interface HTML masquée.
 * A1S_PORT : port de Vite (défaut 5193).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, HIDE_UI_JS, openGame, setView, sleep, startChrome, startVite, waitReady, type Browser } from './a1-shaders-cdp';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports/relief-organique');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const cmd = process.argv[2];
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const SEEDS = (arg('--seeds') ?? 's1,s7').split(',');
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
type View = 'suivi' | 'reperage';
const VIEWS: [View, string][] = [['suivi', 'jeu'], ['reperage', 'entiere']];

async function shading(b: Browser, mode: string) {
  await b.evalJs(`__herocraft.setShading(${JSON.stringify(mode)})`);
  await sleep(300);
  await waitReady(b);
  await sleep(800);
}

async function shoot(b: Browser, rel: string) {
  write(rel, await b.shootJpeg(88));
  const z = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: { x: 640, y: 380, width: 640, height: 360, scale: 2 } });
  write(rel.replace(/\.jpg$/, '-zoom.jpg').replace(/^([^/]+)\//, '$1/zoom/'), new Uint8Array(Buffer.from(z.result.data, 'base64')));
}

/** Interrupteur « Terrasses Warcraft III » du panneau (comme un utilisateur). */
const SET_TERRACE_JS = (on: boolean) => `(() => {
  const c = [...document.querySelectorAll('.lil-gui .controller')].find(e => e.querySelector('.name')?.textContent.trim() === 'Terrasses Warcraft III');
  if (!c) return null; const i = c.querySelector('input'); if (i.checked !== ${on}) i.click(); return i.checked; })()`;

async function etat(b: Browser, base: string) {
  for (const seed of SEEDS) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=actuel`);
    const r = await b.evalJs(SET_TERRACE_JS(false));
    if (r !== false) throw new Error('interrupteur des terrasses introuvable');
    await waitReady(b);
    await b.evalJs(HIDE_UI_JS);
    await sleep(1500);
    for (const mode of ['actuel', 'toon-cartes']) {
      if (mode !== 'actuel') await shading(b, mode);
      for (const [v, name] of VIEWS) { await setView(b, v); await shoot(b, `etat/${seed}-${name}-${mode === 'actuel' ? 'a-actuel' : 'c-toon-cartes'}.jpg`); }
    }
    console.log(`${seed} : état des lieux capturé`);
  }
}

async function final(b: Browser, base: string) {
  for (const seed of SEEDS) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=actuel`);
    for (const mode of ['actuel', 'toon-cartes']) {
      if (mode !== 'actuel') await shading(b, mode);
      for (const [v, name] of VIEWS) { await setView(b, v); await shoot(b, `final/${seed}-${name}-${mode === 'actuel' ? 'a-actuel' : 'c-toon-cartes'}.jpg`); }
    }
    console.log(`${seed} : organique capturé`);
  }
  const seed = SEEDS[0];
  await openGame(b, base, `seed=${seed}&fige=1&relief=terrasses&toon=2`);
  await setView(b, 'suivi');
  await shoot(b, `final/${seed}-jeu-c-toon-cartes-terrasses.jpg`);
  await shading(b, 'actuel');
  await shoot(b, `final/${seed}-jeu-a-actuel-terrasses.jpg`);
  console.log(`${seed} : terrasses capturées`);
}

/** Draw calls en organique (BUD-1) : 6 graines, (a) et (c), deux vues. */
async function budget(b: Browser, base: string) {
  const rows: string[] = ['| graine | état | draw calls, vue de jeu | draw calls, vue entière |', '|---|---|---:|---:|'];
  const json: Record<string, unknown>[] = [];
  for (const seed of ['s1', 's3', 's7', 's10', 's21', 's42']) for (const toon of ['0', '2']) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=${toon}`, 500);
    await b.evalJs('__herocraft.camera()');
    await sleep(800);
    const dc: Record<string, number> = {};
    for (const [v, name] of VIEWS) { await setView(b, v, 800); dc[name] = (await b.evalJs<{ drawCalls: number }>('__herocraft.camera()')).drawCalls; }
    json.push({ seed, toon, ...dc });
    rows.push(`| ${seed} | ${toon === '0' ? '(a) actuel' : '(c) toon + cartes'} | ${dc.jeu} | ${dc.entiere} |`);
  }
  write('budget.md', rows.join('\n') + '\n');
  console.log(rows.join('\n'));
}

const server = await startVite(repo, PORT);
const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
let code = 0;
try {
  if (cmd === 'etat') await etat(b, `http://127.0.0.1:${PORT}`);
  else if (cmd === 'final') await final(b, `http://127.0.0.1:${PORT}`);
  else if (cmd === 'budget') await budget(b, `http://127.0.0.1:${PORT}`);
  else throw new Error(`commande inconnue : ${cmd}`);
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
} catch (e) { console.error(e); code = 1; } finally { b.close(); await server.close(); }
process.exit(code);
