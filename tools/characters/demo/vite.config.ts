// P2 — page de démonstration du rendu (hors application) : la vraie DioramaScene, pilotée par l'URL.
// Lancement (racine du dépôt) : npx vite --config tools/characters/demo/vite.config.ts
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../../..');

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  server: { port: 5176, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } },
});
