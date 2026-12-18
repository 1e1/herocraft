// H5 — page de démonstration du générateur d'architecture (hors application).
// Lancement (racine du dépôt) : npx vite --config tools/h5-demo/vite.config.ts  → http://localhost:5176/?seed=s1
// `public/` du dépôt est servi tel quel : kit sous /kit/, personnage sous /characters/.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  server: { port: 5176, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } },
});
