/**
 * Sonde d'ambiance n° 1 — ce que coûte la scène aujourd'hui ([SPEC-SYS-002] : < 60 draw calls, < 100 000 triangles).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/ambiance-scene-budget.ts [--chrome <chemin>]
 * Lance un serveur Vite (configuration en ligne, aucun fichier de config ajouté) qui sert la page
 * `tools/probes/ambiance-scene-page.ts` (copie adaptée de `tools/h5-demo/main.ts`, vraie `DioramaScene`),
 * pilote Chromium headless (même méthode que `tools/h5-demo/capture.ts`, non modifié) sur les 6 graines de la
 * vue canonique, et écrit tools/probes/reports/ambiance/ambiance-scene-budget.md et scene-budget.json.
 * AMBIANCE_PORT (variable d'environnement) : port de Vite, défaut 5186.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports/ambiance');
mkdirSync(out, { recursive: true });
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const CHROME = arg('--chrome') ?? '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = Number(process.env.AMBIANCE_PORT ?? 5186), DBG = PORT + 4160, W = 1600, H = 900;
const SEEDS = ['s1', 's3', 's7', 's10', 's21', 's42'];
const DC_BUDGET = 60, TRI_BUDGET = 100_000;
const t0 = Date.now();

const HTML = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>sonde ambiance</title>
<style>html,body{margin:0;height:100%;background:#0d1219;overflow:hidden}canvas{width:100%;height:100%;display:block}</style></head>
<body><canvas id="renderCanvas"></canvas><script type="module" src="/ambiance-scene-page.ts"></script></body></html>`;

const server = await createServer({
  configFile: false,
  root: join(repo, 'tools/probes'),
  publicDir: join(repo, 'public'),
  cacheDir: join(tmpdir(), `ambiance-vite-${PORT}`),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, fs: { allow: [repo, realpathSync(join(repo, 'node_modules'))] } },
  plugins: [{
    name: 'ambiance-page',
    configureServer(s) {
      s.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/ambiance-scene.html')) return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(await s.transformIndexHtml(req.url, HTML));
      });
    }
  }]
});
await server.listen();

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ambiance-chrome-'))}`,
  `--window-size=${W},${H}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', 'about:blank'
], { stdio: 'ignore' });

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function waitHttp(url: string, tries = 150) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch { /* attente */ } await sleep(200); }
  throw new Error('timeout ' + url);
}

type MeshRow = { name: string; category: string; subMeshes: number; thinInstances: number; vertices: number; trianglesPerInstance: number; triangles: number; material: string | null; poseInstances?: number; semisInstances?: number };
type Res = {
  error?: string; seed: string; poses: number; drawCalls: number; activeTriangles: number; activeMeshCount: number; meshes: MeshRow[];
  materials: { name: string; className: string }[]; textures: { name: string; className: string; width: number; height: number; mipmaps: boolean; isCube: boolean }[];
  internalTextures: { url: string; width: number; height: number; mipmaps: boolean; isCube: boolean }[];
  terrainVertices: number; terrainTriangles: number; heroCharacterLoaded: boolean; webgl: { version: number; renderer: string | null }; totalVerticesScene: number;
};
const results: Res[] = [];
let exitCode = 0;
try {
  await waitHttp(`http://localhost:${PORT}/ambiance-scene.html`);
  const targets = await (await waitHttp(`http://127.0.0.1:${DBG}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  ws.onmessage = ev => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  for (const seed of SEEDS) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/ambiance-scene.html?seed=${seed}` });
    let res: Res | null = null;
    for (let i = 0; i < 400 && !res; i++) {
      await sleep(200);
      const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__ambiance || null)', returnByValue: true });
      const v = JSON.parse(r.result?.result?.value ?? 'null');
      if (v?.done) res = v;
    }
    if (!res) throw new Error(`pas de résultat pour ${seed}`);
    if (res.error) throw new Error(`${seed} : ${res.error}`);
    results.push(res);
    console.error(`${seed} : ${res.drawCalls} draw calls, ${res.activeTriangles} triangles`);
  }
  ws.close();
} catch (e) {
  console.error(e);
  exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* fini */ }
  await server.close();
}

if (exitCode === 0) {
  const CATS = ['terrain', 'héros', 'kit : habillage seul', 'kit : semis seul', 'kit : habillage + semis', 'gabarits procéduraux', 'autre'];
  const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
  const mib = (b: number) => (b / 1024 / 1024).toFixed(2);
  const L: string[] = [];
  L.push('# Sonde d\'ambiance 1 — coût de la scène actuelle', '');
  L.push(`Vue canonique de \`DioramaScene\` (page copiée de \`tools/h5-demo/main.ts\`), héros chargé, kit chargé, fenêtre ${W}×${H}, Chromium headless (WebGL ${results[0].webgl.version}, rendu : \`${results[0].webgl.renderer}\`). Mesures sur la dernière image après 15 images stables. Budget [SPEC-SYS-002] : < ${DC_BUDGET} draw calls, < ${fmt(TRI_BUDGET)} triangles.`, '');
  L.push('## Total et marge', '');
  L.push('| graine | poses | maillages actifs | draw calls | marge sous 60 | triangles actifs | marge sous 100 000 | sommets du terrain | triangles du terrain | héros chargé |');
  L.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of results) L.push(`| ${r.seed} | ${r.poses} | ${r.activeMeshCount} | ${r.drawCalls} | ${DC_BUDGET - r.drawCalls} | ${fmt(r.activeTriangles)} | ${fmt(TRI_BUDGET - r.activeTriangles)} | ${fmt(r.terrainVertices)} | ${fmt(r.terrainTriangles)} | ${r.heroCharacterLoaded ? 'oui' : 'non (pion)'} |`);
  const dcs = results.map(r => r.drawCalls), trs = results.map(r => r.activeTriangles);
  L.push('', `Marge minimale sur les 6 graines : **${DC_BUDGET - Math.max(...dcs)} draw calls**, **${fmt(TRI_BUDGET - Math.max(...trs))} triangles**.`, '');

  L.push('## Ventilation par poste (draw calls = sous-maillages des maillages actifs ; triangles = triangles × instances)', '');
  L.push(`| graine | ${CATS.map(c => `${c} (dc / tris)`).join(' | ')} | somme dc | écart avec le compteur |`);
  L.push(`|---|${CATS.map(() => '---:').join('|')}|---:|---:|`);
  for (const r of results) {
    let sum = 0;
    const cells = CATS.map(c => {
      const ms = r.meshes.filter(m => m.category === c && m.subMeshes > 0);
      const dc = ms.reduce((a, m) => a + m.subMeshes, 0); sum += dc;
      return `${dc} / ${fmt(ms.reduce((a, m) => a + m.triangles, 0))}`;
    });
    L.push(`| ${r.seed} | ${cells.join(' | ')} | ${sum} | ${r.drawCalls - sum} |`);
  }
  L.push('', 'Pièces du kit par poste (graine : liste) :', '');
  for (const r of results) {
    const by = (c: string) => r.meshes.filter(m => m.category === c).map(m => `${m.name.replace(/^kit_/, '')}×${m.thinInstances}`).join(', ') || '—';
    L.push(`- ${r.seed} — habillage seul : ${by('kit : habillage seul')} ; semis seul : ${by('kit : semis seul')} ; les deux : ${by('kit : habillage + semis')} ; procéduraux : ${by('gabarits procéduraux')} ; autre : ${by('autre')}`);
  }

  L.push('', '## Matériaux et textures', '');
  L.push('| graine | matériaux | dont portés par un maillage actif | textures (scène) | textures chargées (moteur) | mémoire brute (l×h×4) | avec mipmaps (×1,33) |');
  L.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const r of results) {
    const bytes = r.internalTextures.reduce((a, t) => a + t.width * t.height * 4 * (t.isCube ? 6 : 1), 0);
    L.push(`| ${r.seed} | ${r.materials.length} | ${new Set(r.meshes.map(m => m.material).filter(Boolean)).size} | ${r.textures.length} | ${r.internalTextures.length} | ${mib(bytes)} Mio | ${mib(bytes * 1.33)} Mio |`);
  }
  const r0 = results[0];
  L.push('', 'Mémoire calculée sur les textures chargées par le moteur (cubes × 6). La texture 168 × 1 sans url est vraisemblablement la texture d\'os du squelette animé du héros ; 256 × 256 est la table BRDF créée par Babylon.');
  L.push('', `Matériaux (${r0.seed}) : ${r0.materials.map(m => `\`${m.name}\``).join(', ')}.`, '');
  L.push(`Textures (${r0.seed}) :`, '');
  L.push('| nom | classe | largeur × hauteur | mipmaps |', '|---|---|---|---|');
  for (const t of r0.textures) L.push(`| ${t.name.slice(-60)} | ${t.className} | ${t.width} × ${t.height} | ${t.mipmaps ? 'oui' : 'non'} |`);
  L.push('', `Textures internes du moteur (${r0.seed}) :`, '', '| url | largeur × hauteur | mipmaps |', '|---|---|---|');
  for (const t of r0.internalTextures) L.push(`| ${t.url} | ${t.width} × ${t.height} | ${t.mipmaps ? 'oui' : 'non'} |`);

  L.push('', '## Ce que la mesure ne dit pas', '');
  L.push('- Rendu logiciel (SwiftShader) en headless : aucune information sur le GPU d\'une Smart TV ; aucun temps d\'image n\'est relevé, il ne serait pas représentatif.');
  L.push('- Les draw calls sont ceux d\'une image, sans ombres, post-traitement ni particules (la scène n\'en a pas aujourd\'hui) ; l\'interface (HUD, menus) de l\'application n\'est pas dans cette page.');
  L.push('- La mémoire de textures est une estimation non compressée (RGBA8) ; tampons de sommets, d\'indices et d\'instances non comptés ; le format réel en mémoire GPU n\'est pas lisible depuis WebGL.');
  L.push('- Vue canonique seulement : le jeu peut zoomer ou recentrer, ce qui change les maillages actifs.');
  L.push('', `Durée : ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
  const md = L.join('\n') + '\n';
  writeFileSync(join(out, 'ambiance-scene-budget.md'), md);
  writeFileSync(join(out, 'scene-budget.json'), JSON.stringify({ viewport: `${W}x${H}`, budget: { drawCalls: DC_BUDGET, triangles: TRI_BUDGET }, results }, null, 2) + '\n');
  console.log(md);
}
process.exit(exitCode);
