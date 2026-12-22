// MAQUETTE caméra — page de démonstration (hors application).
// Lancement (racine du dépôt) : npx vite --config tools/camera-demo/vite.config.ts  → http://localhost:5177/?seed=s46
// `public/` du dépôt est servi tel quel : kit sous /kit/, personnage sous /characters/.
// CAM_PORT change le port ; le cache de Vite est propre au port.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const port = Number(process.env.CAM_PORT ?? 5177);

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  cacheDir: resolve(tmpdir(), `camera-demo-vite-${port}`),
  server: { port, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } },
});
