/**
 * Petit serveur de la page d'essai, sans dépendance : sert tools/tv-bench/dist/ sur le réseau local et range
 * chaque résultat reçu (POST /resultats, même origine) dans tools/tv-bench/results/<horodatage>-<appareil>.json.
 * Un même essai envoie plusieurs fois (après chaque palier, puis à la fin) : le fichier est réécrit.
 *
 * Usage (racine du dépôt, après la construction) : node tools/tv-bench/serve.mjs [--port 8765] [--dist <dossier>] [--results <dossier>]
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, d) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('--port', process.env.TV_BENCH_PORT ?? 8765));
const DIST = resolve(arg('--dist', join(here, 'dist')));
const RESULTS = resolve(arg('--results', join(here, 'results')));
const MAX_BODY = 8 * 1024 * 1024;

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`Dossier construit introuvable : ${DIST}\nConstruire d'abord : npx vite build --config tools/tv-bench/vite.config.ts`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

/** Nom d'appareil court tiré de l'agent utilisateur : Tizen-6.0, webOS, Chrome-132-Mac… */
function deviceName(ua = '') {
  const tizen = /Tizen\s*([\d.]+)/i.exec(ua);
  const chrome = /Chrome\/(\d+)/.exec(ua);
  let name;
  if (tizen) name = `Tizen-${tizen[1]}`;
  else if (/Web0S|webOS/i.test(ua)) name = 'webOS';
  else name = 'navigateur';
  if (chrome) name += `-Chromium${chrome[1]}`;
  if (/HeadlessChrome/.test(ua)) name += '-headless';
  return name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
}

function saveResult(body) {
  const data = JSON.parse(body);
  if (!data || data.outil !== 'herocraft tv-bench') throw new Error('contenu inattendu');
  const stamp = String(data.idEssai ?? new Date().toISOString()).replace(/[^0-9A-Za-z-]/g, '-').slice(0, 40);
  const file = `${stamp}-${deviceName(data.appareil?.agentUtilisateur)}.json`;
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(join(RESULTS, file), JSON.stringify(data, null, 2) + '\n');
  return { file, etat: data.etat, paliers: Array.isArray(data.paliers) ? data.paliers.length : 0 };
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'POST' && url.pathname.endsWith('/resultats')) {
    let size = 0;
    const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { res.writeHead(413).end(); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const r = saveResult(Buffer.concat(chunks).toString('utf8'));
        console.log(`${new Date().toLocaleTimeString('fr-FR')}  résultat reçu de ${req.socket.remoteAddress} : ${r.file} (${r.etat}, ${r.paliers} paliers)`);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, fichier: r.file }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: false, erreur: String(e.message ?? e) }));
      }
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(DIST, path));
  if (file !== DIST && !file.startsWith(DIST + sep)) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('introuvable'); return; }
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': statSync(file).size,
    'Cache-Control': 'no-store'
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  const addrs = Object.values(networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
  console.log(`Page d'essai servie depuis ${DIST}`);
  console.log(`Résultats rangés dans ${RESULTS}\n`);
  console.log('À ouvrir sur le téléviseur (même réseau que ce PC) :');
  for (const a of addrs) console.log(`  http://${a}:${PORT}/`);
  if (!addrs.length) console.log('  (aucune adresse réseau trouvée : ce PC est-il connecté ?)');
  console.log(`Sur ce PC : http://localhost:${PORT}/\nArrêt : Ctrl+C`);
});
