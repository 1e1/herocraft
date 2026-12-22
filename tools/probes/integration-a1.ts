/**
 * Captures de la fusion A1 (architecture v1.3, lacs de forme naturelle, relief organique par défaut, voie de shader).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/integration-a1.ts [--chrome <chemin>] [--seeds s1,s2]
 * Jeu réel (`index.html`), relief par défaut (organique), temps figé, interface HTML masquée, 1920×1080 :
 * par graine, vue de jeu et vue entière, en rendu actuel puis toon + cartes, plus un zoom du centre de chaque image.
 * JPEG seulement → tools/probes/reports/integration-a1/. A1S_PORT : port de Vite (défaut 5193).
 * Graines par défaut : s1 (camp fortifié et village) et s2 (sanctuaire clos et village), choisies parce qu'elles
 * portent des enceintes.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, HIDE_UI_JS, openGame, setView, sleep, startChrome, startVite, waitReady, type Browser } from './a1-shaders-cdp';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports/integration-a1');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const SEEDS = (arg('--seeds') ?? 's1,s2').split(',');
const VIEWS = [['suivi', 'jeu'], ['reperage', 'entiere']] as const;
const write = (rel: string, data: Uint8Array) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };

async function shading(b: Browser, mode: string) {
  await b.evalJs(`__herocraft.setShading(${JSON.stringify(mode)})`);
  await sleep(300);
  await waitReady(b);
  await sleep(800);
}

async function shoot(b: Browser, rel: string) {
  write(rel, await b.shootJpeg(85));
  const z = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, clip: { x: 640, y: 380, width: 640, height: 360, scale: 2 } });
  write(`zoom/${rel.replace(/\.jpg$/, '-zoom.jpg')}`, new Uint8Array(Buffer.from(z.result.data, 'base64')));
}

const server = await startVite(repo, PORT);
const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
let code = 0;
try {
  const base = `http://127.0.0.1:${PORT}`;
  for (const seed of SEEDS) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=actuel`);
    await b.evalJs(HIDE_UI_JS);
    for (const mode of ['actuel', 'toon-cartes']) {
      if (mode !== 'actuel') await shading(b, mode);
      for (const [v, name] of VIEWS) { await setView(b, v); await shoot(b, `${seed}-${name}-${mode === 'actuel' ? 'a-actuel' : 'c-toon-cartes'}.jpg`); }
    }
    console.log(`${seed} : capturé`);
  }
  if (b.pageErrors.length) console.log('messages de la page :', b.pageErrors.slice(0, 10));
} catch (e) { console.error(e); code = 1; } finally { b.close(); await server.close(); }
process.exit(code);
