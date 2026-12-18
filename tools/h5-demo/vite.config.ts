// H5 — page de démonstration du générateur d'architecture (hors application).
// Lancement (racine du dépôt) : npx vite --config tools/h5-demo/vite.config.ts  → http://localhost:5176/?seed=s1
// `public/` du dépôt est servi tel quel : kit sous /kit/, personnage sous /characters/.
// H5_PORT change le port (plusieurs démonstrations en parallèle) ; le cache de Vite est propre au port.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const port = Number(process.env.H5_PORT ?? 5176);

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  cacheDir: resolve(tmpdir(), `h5-demo-vite-${port}`),
  server: { port, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } },
});
